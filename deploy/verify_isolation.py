import hashlib
import hmac
import json
import os
import secrets
import socket
import ssl
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from http.cookiejar import CookieJar
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4


ROOT = Path(__file__).resolve().parents[1]
DOCKER_ENV = {key: value for key, value in os.environ.items()
              if not key.upper().startswith(("MODZONE_", "COMPOSE_"))
              and key.upper() not in {"DOCKER_HOST", "DOCKER_CONTEXT"}}

SEED = """
import os
from decimal import Decimal
from io import BytesIO
from uuid import uuid4
from unittest.mock import patch
from PIL import Image
from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.test import override_settings
from store.models import (Category, Order, Product, ProductReview, ProductVariant, StoreSettings,
                          TelegramProfile)
from store.services.checkout import place_order
from store.services.notification_delivery import dispatch_one
from store.services.store_roles import group_name
from django.contrib.auth.models import Group

label = os.environ["FIXTURE_LABEL"]
identifier = int(os.environ["FIXTURE_TELEGRAM_ID"])
quantity = int(os.environ["FIXTURE_STOCK"])
buyer = User.objects.create_user("buyer-fixture")
User.objects.create_superuser("staff-fixture", password=os.environ["FIXTURE_PASSWORD"])
seller = User.objects.create_user("seller-fixture", password=os.environ["FIXTURE_PASSWORD"], is_staff=True)
seller.groups.add(Group.objects.get(name=group_name("owner")))
TelegramProfile.objects.create(user=buyer, telegram_id=identifier, can_message=True, notify_confirmation=True)
category = Category.objects.create(name="Fixture", slug="fixture")
product = Product.objects.create(category=category, name=label, is_published=True)
variant = ProductVariant.objects.create(product=product, sku="FIXTURE", price=Decimal("95"), stock_qty=quantity)
StoreSettings.objects.filter(pk=1).update(pickup_enabled=True, pickup_details="Fixture pickup")
order, _ = place_order(buyer, uuid4(), {
    "customer_name":"Fixture", "phone":"+998901234567", "fulfillment":"pickup", "address":"",
    "comment":"", "payment_method":"cash", "language":"ru", "delivery_zone":"",
    "items":[{"variant_id":variant.pk, "quantity":1}], "expected_subtotal":Decimal("95"),
    "expected_delivery_fee":Decimal(0),
})
review = ProductReview.objects.create(product=product, customer=buyer, rating=5)
image = BytesIO()
Image.new("RGB", (2, 2), color=(quantity * 20, 50, 100)).save(image, "JPEG")
review.photos.create(image=ContentFile(image.getvalue(), name="fixture.jpg"))
with open("/data/media/fixture.txt", "w") as fh:
    fh.write(label)
with override_settings(MODZONE_DEMO_NOTIFY=True), patch(
    "store.services.notification_delivery._send", return_value={"ok": True}
) as send:
    assert dispatch_one()
    assert send.call_args.args[0] == identifier
print("fixture order=%s product=%s recipient verified" % (order.pk, product.pk))
"""


class ComposeError(RuntimeError):
    pass


def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


class Store:
    def __init__(self, directory, host="127.0.0.1", identity=None):
        unique = uuid4().hex[:12]
        self.project = f"modzone-synthetic-{unique}"
        self.host = host
        self.port = free_port()
        self.identity = identity or uuid4()
        self.secret = secrets.token_urlsafe(64)
        self.bot = f"synthetic-{secrets.token_urlsafe(24)}"
        self.password = secrets.token_urlsafe(24)
        self.directory = directory
        self.https = f"https://{host}:{self.port}"
        app, database, compose = (directory / f"{self.project}.{suffix}" for suffix in ("app", "db", "conf"))
        app.write_text(
            f"MODZONE_STORE_UUID={self.identity}\nALLOWED_HOSTS={host}\nSECRET_KEY={self.secret}\n"
            f"DB_NAME=synthetic\nDB_USER=fixture\nDB_PASSWORD={self.password}\n"
            f"MODZONE_SYNTHETIC_STORE=1\nMODZONE_SYNTHETIC_BOT_TOKEN={self.bot}\n", encoding="utf-8",
        )
        database.write_text(
            f"POSTGRES_DB=synthetic\nPOSTGRES_USER=fixture\nPOSTGRES_PASSWORD={self.password}\n", encoding="utf-8",
        )
        compose.write_text(
            f"MODZONE_PROJECT={self.project}\nMODZONE_PUBLIC_HOST={host}\nMODZONE_HTTPS_PORT={self.port}\n"
            f"MODZONE_APP_ENV={app.as_posix()}\nMODZONE_POSTGRES_ENV={database.as_posix()}\n", encoding="utf-8",
        )
        self.command = [
            "docker", "compose", "--env-file", str(compose), "-f", str(ROOT / "compose.store.yml"), "-p", self.project,
        ]

    def compose(self, *args, capture=False, data=None):
        result = subprocess.run(
            [*self.command, *args], cwd=ROOT, check=False, input=data,
            stdout=subprocess.PIPE if capture else None, env=DOCKER_ENV,
        )
        if result.returncode:
            raise ComposeError(f"{self.project}: Compose {args[0]} failed ({result.returncode})")
        return result.stdout

    def prepare(self, label, identifier, stock):
        self.compose("config", "--quiet")
        self.compose("up", "-d", "--wait", "db")
        self.compose("run", "--rm", "backend", "python", "manage.py", "migrate", "--noinput")
        for _ in range(2):
            self.compose("run", "--rm", "backend", "python", "manage.py", "provision_store", "--name", label)
        self.compose(
            "run", "--rm", "-e", f"FIXTURE_LABEL={label}", "-e", f"FIXTURE_TELEGRAM_ID={identifier}",
            "-e", f"FIXTURE_STOCK={stock}", "-e", f"FIXTURE_PASSWORD={self.password}", "backend",
            "python", "manage.py", "shell", "-c", SEED,
        )

    def start(self):
        self.compose("up", "-d", "--wait", "--wait-timeout", "100", "backend", "proxy")
        ca = self.directory / f"{self.project}.crt"
        last = "waiting for certificate"
        for _ in range(15):
            try:
                ca.write_bytes(self.compose("exec", "-T", "proxy", "cat", "/data/caddy/pki/authorities/local/root.crt",
                                           capture=True))
                self.context = ssl.create_default_context(cafile=str(ca))
                self.client = self.opener()
                status, _, _ = self.read("/health/ready/")
                if status == 200:
                    return
                last = f"readiness HTTP {status}"
            except (ComposeError, OSError) as error:
                last = str(error)
            time.sleep(1)
        self.compose("logs", "--tail", "30", "proxy", "backend")
        raise AssertionError(f"Synthetic HTTPS readiness failed: {last}")

    def opener(self):
        return urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            urllib.request.HTTPSHandler(context=self.context),
            urllib.request.HTTPCookieProcessor(CookieJar()),
        )

    def read(self, path, *, data=None, headers=None, client=None):
        request = urllib.request.Request(self.https + path, data=data, headers=headers or {})
        try:
            with (client or self.client).open(request, timeout=10) as response:
                return response.status, response.read(), response.geturl()
        except urllib.error.HTTPError as error:
            return error.code, error.read(), error.geturl()

    def login_customer(self, identifier):
        session = json.loads(self.read("/api/auth/session/")[1])
        fields = {"auth_date": str(int(time.time())), "query_id": uuid4().hex, "user": json.dumps({"id": identifier})}
        canonical = "\n".join(f"{key}={value}" for key, value in sorted(fields.items())).encode()
        signing_key = hmac.digest(b"WebAppData", self.bot.encode(), hashlib.sha256)
        fields["hash"] = hmac.new(signing_key, canonical, hashlib.sha256).hexdigest()
        result = self.read("/api/auth/telegram/", data=json.dumps({"init_data": urllib.parse.urlencode(fields)}).encode(),
                           headers={"Content-Type": "application/json", "X-CSRFToken": session["csrf"], "Origin": self.https})
        assert result[0] == 200

    def login_staff(self):
        client = self.opener()
        assert self.read("/admin/login/", client=client)[0] == 200
        csrf = next(
            cookie.value for handler in client.handlers if hasattr(handler, "cookiejar")
            for cookie in handler.cookiejar if cookie.name.startswith("modzone_csrf_")
        )
        data = urllib.parse.urlencode({
            "username": "staff-fixture", "password": self.password, "csrfmiddlewaretoken": csrf, "next": "/admin/",
        }).encode()
        result = self.read("/admin/login/", data=data, headers={"Origin": self.https}, client=client)
        assert result[0] == 200 and result[2].endswith("/admin/")
        return client

    def login_seller(self):
        client = self.opener()
        session = json.loads(self.read("/api/seller/v1/session/", client=client)[1])
        assert session["employee"] is None
        body = json.dumps({"username": "seller-fixture", "password": self.password}).encode()
        result = self.read("/api/seller/v1/login/", data=body, headers={
            "Content-Type": "application/json", "X-CSRFToken": session["csrf_token"], "Origin": self.https,
        }, client=client)
        assert result[0] == 200
        assert json.loads(result[1])["employee"]["username"] == "seller-fixture"
        assert self.read("/api/seller/v1/orders/1/", client=client)[0] == 200
        assert self.read("/api/seller/v1/review-photos/1/", client=client)[0] == 200
        assert self.read("/api/review-photos/1/", client=client)[0] == 404
        assert self.read("/api/orders/1/", client=client)[0] == 403
        return client

    def backup_to(self, target):
        dump = self.compose("exec", "-T", "db", "pg_dump", "-U", "fixture", "-d", "synthetic", "-Fc", capture=True)
        media = self.compose("exec", "-T", "backend", "tar", "-C", "/data", "-cf", "-", "media", "media_reviews", capture=True)
        target.compose("up", "-d", "--wait", "db")
        target.compose("exec", "-T", "db", "pg_restore", "-U", "fixture", "-d", "synthetic",
                       "--no-owner", "--no-privileges", "--exit-on-error", data=dump)
        target.compose("run", "--rm", "-T", "--no-deps", "backend", "tar", "-C", "/data", "-xf", "-", data=media)
        target.compose("run", "--rm", "backend", "python", "manage.py", "verify_store_identity")


def session_value(client):
    return next(cookie.value for handler in client.handlers if hasattr(handler, "cookiejar")
                for cookie in handler.cookiejar if cookie.name.startswith("modzone_")
                and not cookie.name.startswith("modzone_csrf_"))


def run(directory):
    endpoint = subprocess.check_output(
        ["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], env=DOCKER_ENV, text=True,
    ).strip()
    if not endpoint.startswith(("npipe://", "unix://")):
        raise RuntimeError("Isolation tests require a local Docker engine")
    a, b = Store(directory), Store(directory, "localhost")
    restored = Store(directory, identity=a.identity)
    instances = (a, b, restored)
    try:
        for store, label, identifier, stock in ((a, "Synthetic A", 10101, 5), (b, "Synthetic B", 20202, 9)):
            store.prepare(label, identifier, stock)
            store.start()
            assert json.loads(store.read("/api/storefront/")[1])["brand"]["name"] == label
            assert store.read("/media/fixture.txt")[1].decode() == label
            assert store.read("/api/review-photos/1/")[0] == 404
            assert store.read("/media/photos/fixture.jpg")[0] == 404
            store.login_customer(identifier)
            assert store.read("/api/review-photos/1/")[0] == 200
            assert json.loads(store.read("/api/orders/1/")[1])["number"] == "MZ-1"
            product = json.loads(store.read("/api/products/1/")[1])
            assert product["name"] == label and product["variants"][0]["stock_qty"] == stock - 1
        assert a.identity != b.identity
        seller_a = a.login_seller()
        b.login_seller()
        assert a.read("/api/seller/v1/orders/1/")[0] == 401
        assert json.loads(a.read("/api/store/")[1])["id"] == str(a.identity)
        assert json.loads(b.read("/api/store/")[1])["id"] == str(b.identity)
        token = next(cookie.value for handler in seller_a.handlers if hasattr(handler, "cookiejar")
                     for cookie in handler.cookiejar if cookie.name.endswith("_seller"))
        cookie = {"Cookie": f"modzone_{b.identity.hex}_seller={token}"}
        assert b.read("/api/seller/v1/orders/1/", headers=cookie, client=b.opener())[0] == 401
        assert a.read("/api/review-photos/1/")[1] != b.read("/api/review-photos/1/")[1]
        staff_a = a.login_staff()
        b.login_staff()
        for client, path, expected in ((a.client, "/api/orders/1/", 403), (staff_a, "/admin/", 200)):
            response = b.read(path, headers={"Cookie": f"modzone_{b.identity.hex}={session_value(client)}"}, client=b.opener())
            assert response[0] == expected
            if path == "/admin/":
                assert "/admin/login/" in response[2]
        a.backup_to(restored)
        restored.start()
        assert restored.identity == a.identity
        assert restored.read("/media/fixture.txt")[1] == b"Synthetic A"
        restored.login_customer(10101)
        assert restored.read("/api/review-photos/1/")[1] == a.read("/api/review-photos/1/")[1]
        assert restored.read("/api/orders/1/")[1] == a.read("/api/orders/1/")[1]
        assert b.read("/media/fixture.txt")[1] == b"Synthetic B"
        print("PASS two-store customer/seller/admin sessions, catalog, stock, orders, protected media, mocked routing and isolated restore")
    finally:
        for store in instances:
            assert store.project.startswith("modzone-synthetic-")
            store.compose("down", "--volumes")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="modzone-isolation-") as temporary:
        run(Path(temporary))
