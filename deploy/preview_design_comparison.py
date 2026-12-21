import argparse
import base64
import csv
from io import BytesIO
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory
from threading import Event

from verify_isolation import DOCKER_ENV, ROOT, Store

FIXTURE_USER = 410150


def fixture_assets(lab, fixture):
    images = lab / "public" / "demo-images"
    rights = {}
    for table in ("sources.tsv", "stage09-sources.tsv"):
        with (images / table).open(encoding="utf-8", newline="") as stream:
            rights.update({row["filename"]: row for row in csv.DictReader(stream, delimiter="\t")})
    names = {path.rsplit("/", 1)[-1] for path in re.findall(r'"/demo-images/([A-Za-z0-9.-]+)"', json.dumps(fixture))}
    archive = BytesIO()
    with tarfile.open(fileobj=archive, mode="w") as bundle:
        for name in sorted(names):
            license_row = rights.get(name)
            if not license_row or license_row["license"] != "https://www.pexels.com/license/":
                raise ValueError(f"Missing preview photo license: {name}")
            content = (images / name).read_bytes()
            info = tarfile.TarInfo(f"lab/{name}")
            info.size = len(content)
            bundle.addfile(info, BytesIO(content))
    return archive.getvalue(), len(names)


def set_caddy(config, token=None, cookie_name=None):
    route = 'respond "Synthetic preview is initializing" 503'
    if token and cookie_name:
        if not re.fullmatch(r"[A-Za-z0-9_-]+", token) or not re.fullmatch(r"modzone_[a-f0-9]{32}", cookie_name):
            raise ValueError("Unexpected synthetic session cookie")
        route = f'header Set-Cookie "{cookie_name}={token}; Path=/; Secure; HttpOnly; SameSite=Lax"\n        header Cache-Control "no-store"\n        redir /profile 303'
    original = (ROOT / "deploy" / "Caddyfile").read_text(encoding="utf-8")
    config.write_text(original.replace("    @backend path", f"    handle /__lab-login {{\n        {route}\n    }}\n\n    @backend path", 1), encoding="utf-8")


def run(lab, profile):
    endpoint = subprocess.check_output(
        ["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], env=DOCKER_ENV, text=True,
    ).strip()
    if not endpoint.startswith(("npipe://", "unix://")):
        raise RuntimeError("Preview requires a local Docker engine")
    exported = subprocess.check_output(["node", str(ROOT / "deploy" / "read_lab_fixture.mjs"), str(lab), profile])
    fixture = json.loads(exported)
    tar, assets = fixture_assets(lab, fixture)
    seed = (ROOT / "deploy" / "seed_lab_fixture.py").read_text(encoding="utf-8")
    seed = "FIXTURE = " + repr(base64.b64encode(exported).decode()) + "\n" + seed
    with TemporaryDirectory(prefix="modzone-design-compare-") as directory:
        root = Path(directory)
        store = Store(root)
        config = root / "Caddyfile"
        manifest = root / "manifest.json"
        override = root / "compose.json"
        manifest.write_text("{}", encoding="utf-8")
        set_caddy(config)
        override.write_text(json.dumps({"services": {"backend": {"image": "modzone-backend:lab-compare"}, "proxy": {
            "image": "modzone-proxy:lab-compare",
            "volumes": [
                config.as_posix() + ":/etc/caddy/Caddyfile:ro",
                (lab / "src/assets/icons/categories").as_posix() + ":/srv/customer/__lab-art:ro",
                manifest.as_posix() + ":/srv/customer/__lab-fixture.json:ro",
            ],
        }}}), encoding="utf-8")
        store.command.extend(["-f", str(override)])
        try:
            store.compose("up", "-d", "--wait", "db")
            store.compose("run", "--rm", "backend", "python", "manage.py", "migrate", "--noinput")
            store.compose("run", "--rm", "backend", "python", "manage.py", "provision_store", "--name", "Modzone")
            store.compose("run", "--rm", "-T", "--no-deps", "backend", "tar", "-C", "/data/media", "-xf", "-", data=tar)
            result = store.compose("run", "--rm", "-T", "backend", "python", "manage.py", "shell", data=seed.encode(), capture=True)
            record = next(line[len("LAB_MANIFEST "):] for line in result.decode().splitlines() if line.startswith("LAB_MANIFEST "))
            info = json.loads(record)
            for direction in fixture["directions"]:
                for category in direction["categories"]:
                    category["children"] = [
                        {"id": info["category_ids"][title], "name": title}
                        for title in category.get("matches", []) if title in info["category_ids"]
                    ]
            collection_banners = {
                info["collection_ids"][key]: fixture["banners"][slot]
                for key, slot in (("everyday", "everyday"), ("season", "category"))
                if key in info["collection_ids"] and slot in fixture["banners"]
            }
            manifest.write_text(json.dumps({
                "profile": profile, "products": info["products"], "orders": info["orders"],
                "directions": fixture["directions"], "banners": fixture["banners"],
                "collectionBanners": collection_banners,
            }), encoding="utf-8")
            store.start()
            assert json.loads(store.read("/api/store/")[1])["id"] == info["id"]
            assert store.read("/api/orders/")[0] == 403
            store.login_customer(FIXTURE_USER)
            cookies = [cookie for handler in store.client.handlers if hasattr(handler, "cookiejar") for cookie in handler.cookiejar]
            session = next(cookie for cookie in cookies if cookie.name == f"modzone_{store.identity.hex}")
            set_caddy(config, session.value, session.name)
            store.compose("restart", "proxy")
            store.start()
            visitor = store.opener()
            assert store.read("/__lab-login", client=visitor)[0] == 200
            assert len(json.loads(store.read("/api/orders/", client=visitor)[1])) == len(info["orders"])
            assert len(json.loads(store.read("/api/favorites/", client=visitor)[1])) == info["favorites"]
            assert store.read("/__lab-art/modzone-shoes.svg", client=visitor)[0] == 200
            print("Original:", "http://127.0.0.1:5173/?store=" + profile + "&design=bloom&lang=ru&theme=light", flush=True)
            print("Customer:", store.https + "/", flush=True)
            print("Synthetic login:", store.https + "/__lab-login", flush=True)
            print("Local CA:", root / (store.project + ".crt"), flush=True)
            print("Inventory:", json.dumps({
                **{key: value for key, value in info.items() if key not in {"id", "orders", "products", "category_ids", "collection_ids"}},
                "products": len(info["products"]), "orders": len(info["orders"]), "licensed_images": assets,
            }), flush=True)
            Event().wait()
        except KeyboardInterrupt:
            pass
        finally:
            assert store.project.startswith("modzone-synthetic-")
            store.compose("down", "--volumes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lab", type=Path, default=ROOT.parent / "Modzone-Design-Lab")
    parser.add_argument("--store", choices=("multi", "women", "men", "footwear", "accessories"), default="multi")
    args = parser.parse_args()
    run(args.lab.resolve(strict=True), args.store)
