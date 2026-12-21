"""Run two loopback Seller stores and a synthetic gateway in independent projects."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import ssl
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from http.cookiejar import CookieJar
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event

from preview_design_comparison import fixture_assets
from verify_isolation import DOCKER_ENV, ROOT, Store, free_port

BUYER = 410150
STAFF = 410151


def run(*args, capture=False):
    return subprocess.check_output(args, cwd=ROOT, env=DOCKER_ENV) if capture else subprocess.run(
        args, cwd=ROOT, env=DOCKER_ENV, check=True,
    )


def textfile(path, content):
    path.write_text(content, encoding="utf-8")
    return path.as_posix()


def server_request(url, client, data=None, headers=None):
    request = urllib.request.Request(url, data=None if data is None else json.dumps(data).encode(), headers=headers or {})
    try:
        with client.open(request, timeout=12) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def store_credentials(store):
    return {f"seller-{role}": store.password for role in ("owner", "manager", "inventory", "finance")}


def prepare(store, directory, stack, gateway_network, registry):
    seller_port = free_port()
    origin = f"https://localhost:{seller_port}"
    credential = secrets.token_urlsafe(36)
    registry[str(store.identity)] = {"name": "Modzone " + stack, "origin": origin, "credential": credential}
    app = directory / (store.project + ".app")
    content = app.read_text(encoding="utf-8").replace("ALLOWED_HOSTS=127.0.0.1", "ALLOWED_HOSTS=127.0.0.1,localhost")
    app.write_text(content + f"MODZONE_SELLER_GATEWAY=http://gateway:8000\nMODZONE_SELLER_GATEWAY_CREDENTIAL={credential}\n",
                   encoding="utf-8")
    env = directory / (store.project + ".conf")
    with env.open("a", encoding="utf-8") as config:
        config.write(f"MODZONE_SELLER_ORIGIN={origin}\nMODZONE_SELLER_HOST=localhost\nMODZONE_SELLER_PORT={seller_port}\n"
                     "MODZONE_PROXY_IMAGE=modzone-proxy:lab-verified\nMODZONE_BACKEND_IMAGE=modzone-backend:seller-preview\n"
                     f"MODZONE_SELLER_IMAGE={os.environ.get('MODZONE_SELLER_PREVIEW_IMAGE', 'modzone-seller:local')}\n")
    overlay = textfile(directory / (store.project + ".json"), json.dumps({
        "services": {"backend": {"networks": ["gateway_access"]}},
        "networks": {"gateway_access": {"external": True, "name": gateway_network}},
    }))
    store.command.extend(("-f", str(ROOT / "compose.seller.yml"), "-f", overlay))
    return origin


def seed(store, stack):
    lab = ROOT.parent / "Modzone-Design-Lab"
    dataset = run("node", str(ROOT / "deploy/read_lab_fixture.mjs"), str(lab), stack, capture=True)
    media, _ = fixture_assets(lab, json.loads(dataset))
    store.compose("up", "-d", "--wait", "db")
    store.compose("run", "--rm", "backend", "python", "manage.py", "migrate", "--noinput")
    store.compose("run", "--rm", "backend", "python", "manage.py", "provision_store", "--name", f"Modzone {stack}")
    store.compose("run", "--rm", "-T", "--no-deps", "backend", "tar", "-C", "/data/media", "-xf", "-", data=media)
    source = "FIXTURE = " + repr(base64.b64encode(dataset).decode()) + "\n" + (ROOT / "deploy/seed_lab_fixture.py").read_text(encoding="utf-8")
    source += "\nFIXTURE_PASSWORD = " + repr(store.password) + "\n"
    source += """
from django.contrib.auth.models import Group
from django.utils import timezone
from store.models import FinancialCase, Refund, SellerTelegramLink
from store.services.store_roles import group_name
crew = {}
for role in ("owner", "manager", "inventory", "finance"):
    employee = User.objects.create_user("seller-" + role, password=FIXTURE_PASSWORD, is_staff=True)
    employee.groups.add(Group.objects.get(name=group_name(role)))
    crew[role] = employee
manager, finance = crew["manager"], crew["finance"]
SellerTelegramLink.objects.create(employee=manager, telegram_id=410151)
for counter, current in enumerate(Order.objects.filter(total_price__gt=0).order_by("pk")[:3]):
    Order.objects.filter(pk=current.pk).update(payment_status=Order.PaymentStatus.VERIFIED, payment_method=Order.Payment.TRANSFER)
    payment = OrderEvent.objects.create(
        order=current, actor=finance, status=current.status, kind="verify_payment", payment_status="verified",
        financial_amount=current.total_price, financial_currency="UZS", financial_method="transfer",
        financial_reference="fixture-payment-" + str(current.pk),
    )
    if counter < 2:
        settlement = {"confirmed_at": timezone.now(), "confirmed_by": finance, "external_reference": "fixture-refund"} if counter == 0 else {}
        Refund.objects.create(order=current, payment_event=payment, requested_by=manager, amount=current.total_price,
                              currency="UZS", method="transfer", reason="Synthetic fixture",
                              idempotency_key=uuid4(), state="confirmed" if not counter else "pending", **settlement)
        Order.objects.filter(pk=current.pk).update(payment_status="refunded" if not counter else "refund_pending")
    else:
        FinancialCase.objects.create(order=current, responsible=finance, category="mismatch",
                                     amount=current.total_price, currency="UZS")
"""
    store.compose("run", "--rm", "-T", "backend", "python", "manage.py", "shell", data=source.encode(), capture=True)
    return len(json.loads(dataset)["products"])


def proof(bot):
    fields = {"auth_date": str(int(time.time())), "query_id": secrets.token_hex(12), "user": json.dumps({"id": STAFF})}
    key = hmac.digest(b"WebAppData", bot.encode(), hashlib.sha256)
    fields["hash"] = hmac.new(key, "\n".join(f"{k}={v}" for k, v in sorted(fields.items())).encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(fields)


def verify(store, origin, gateway_url, bot, credential, directory, product_count):
    store.start()
    store.compose("up", "-d", "seller")
    ca = directory / (store.project + "-seller.crt")
    for _ in range(20):
        try:
            ca.write_bytes(store.compose("exec", "-T", "seller", "cat", "/data/caddy/pki/authorities/local/root.crt", capture=True))
            break
        except (OSError, ValueError, RuntimeError):
            time.sleep(1)
    context = ssl.create_default_context(cafile=str(ca))

    def client():
        return urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context),
                                           urllib.request.HTTPCookieProcessor(CookieJar()))

    def seller(path, http, data=None, headers=None):
        return server_request(origin + path, http, data, headers)

    anon = client()
    assert seller("/", anon)[0] == 200
    assert seller("/api/auth/session/", anon)[0] == 404
    assert store.read("/api/seller/v1/session/")[0] == 404
    assert seller("/api/seller/v1/orders/", anon)[0] == 401
    robot = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    assert server_request(gateway_url + "/v1/store/route/", robot, {"telegram_id": STAFF, "enabled": True}, {
        "Content-Type": "application/json", "Authorization": "Bearer " + credential,
        "X-Modzone-Store": str(store.identity),
    })[0] == 200
    for role in ("owner", "finance", "inventory"):
        http = client()
        session = json.loads(seller("/api/seller/v1/session/", http)[1])
        status, response = seller("/api/seller/v1/login/", http, {
            "username": "seller-" + role, "password": store.password,
        }, {"Origin": origin, "Content-Type": "application/json", "X-CSRFToken": session["csrf_token"]})
        assert status == 200, status
        assert json.loads(response)["employee"]["username"] == "seller-" + role
        if role == "owner":
            assert json.loads(seller("/api/seller/v1/products/", http)[1])["count"] == product_count
        if role == "inventory":
            assert seller("/api/seller/v1/orders/", http)[0] == 403
    http = client()
    session = json.loads(seller("/api/seller/v1/session/", http)[1])
    payload = {"init_data": proof(bot)}
    headers = {"Origin": origin, "Content-Type": "application/json", "X-CSRFToken": session["csrf_token"]}
    status, response = seller("/api/seller/v1/telegram/login/", http, payload, headers)
    assert status == 200, status
    assert json.loads(response)["employee"]["username"] == "seller-manager"
    headers["X-CSRFToken"] = json.loads(response)["csrf_token"]
    assert seller("/api/seller/v1/telegram/login/", http, payload, headers)[0] == 403
    print("Seller:", origin, "products:", product_count, "TLS:", ca, flush=True)


def main(directory):
    stores = [(Store(directory), "multi"), (Store(directory), "women")]
    registry = {}
    gateway_project = "modzone-synthetic-gateway-" + secrets.token_hex(5)
    gateway_network = gateway_project + "_gateway_private"
    gateway_port = free_port()
    origins = [prepare(store, directory, name, gateway_network, registry) for store, name in stores]
    bot = "synthetic-" + secrets.token_urlsafe(24)
    secret = secrets.token_urlsafe(40)
    secret_file = textfile(directory / "gateway.app", f"SECRET_KEY={secrets.token_urlsafe(64)}\n"
                              f"GATEWAY_DB_NAME=gateway_preview\nGATEWAY_DB_USER=fixture\nGATEWAY_DB_PASSWORD={secret}\n"
                              f"GATEWAY_ALLOWED_HOSTS=localhost,127.0.0.1,gateway\nGATEWAY_BOT_TOKEN={bot}\n"
                              f"GATEWAY_WEBHOOK_SECRET={secrets.token_urlsafe(32)}\nGATEWAY_STORES_JSON={json.dumps(registry)}\n")
    db_file = textfile(directory / "gateway.db", f"POSTGRES_DB=gateway_preview\nPOSTGRES_USER=fixture\nPOSTGRES_PASSWORD={secret}\n")
    env_file = textfile(directory / "gateway.env", f"MODZONE_GATEWAY_PROJECT={gateway_project}\nMODZONE_GATEWAY_PORT={gateway_port}\n"
                        f"MODZONE_GATEWAY_POSTGRES_ENV={db_file}\nMODZONE_GATEWAY_APP_ENV={secret_file}\n"
                        "MODZONE_GATEWAY_IMAGE=modzone-backend:seller-preview\n")
    override = textfile(directory / "gateway.json", json.dumps({"services":{"gateway":{"environment":{
        "DJANGO_SETTINGS_MODULE":"config.settings.gateway_preview",
    }}}}))
    gateway = ("docker","compose","--env-file",env_file,"-f",str(ROOT/"compose.gateway.yml"),"-f",override,"-p",gateway_project)
    try:
        run(*gateway,"up","-d","--wait","gateway-db")
        run(*gateway,"run","--rm","gateway","python","manage.py","migrate","--noinput")
        run(*gateway,"up","-d","gateway")
        start = f"http://127.0.0.1:{gateway_port}"
        for (store, name), origin in zip(stores, origins, strict=True):
            try:
                count = seed(store, name)
                verify(store, origin, start, bot, registry[str(store.identity)]["credential"], directory, count)
            except Exception:
                print("Seller preview failed on", name, flush=True)
                raise
        login_file = textfile(directory / "seller-preview-logins.json", json.dumps({
            origin: store_credentials(store) for (store, _), origin in zip(stores, origins, strict=True)
        }, indent=2))
        print("Local synthetic logins:", login_file, flush=True)
        print("Distinct origins, staff roles and mocked Telegram login + replay verified.", flush=True)
        Event().wait()
    except KeyboardInterrupt:
        pass
    finally:
        for store, _ in stores:
            if store.project.startswith("modzone-synthetic-"):
                store.compose("down", "--volumes")
        run(*gateway, "down", "--volumes")


if __name__ == "__main__":
    engine = run("docker","context","inspect","--format","{{.Endpoints.docker.Host}}",capture=True).decode().strip()
    if not engine.startswith(("npipe://","unix://")):
        raise SystemExit("Seller preview requires a local Docker engine")
    with TemporaryDirectory(prefix="modzone-seller-preview-") as directory:
        main(Path(directory))
