import hashlib
import hmac
import json
import time
from urllib.parse import urlencode
from uuid import uuid4
from unittest.mock import patch

from django.test import Client, TestCase
from django.utils import timezone

from .models import Route, Ticket
from .views import digest


class GatewayTests(TestCase):
    def setUp(self):
        self.first, self.second = uuid4(), uuid4()
        self.identity = 110099
        self.origins = {self.first: "https://first.test", self.second: "https://second.test"}
        self.credentials = {store: uuid4().hex + uuid4().hex for store in self.origins}
        self.context = self.settings(SELLER_GATEWAY_STORES={
            str(store): {"origin": origin, "name": origin, "credential": self.credentials[store]}
            for store, origin in self.origins.items()
        })
        self.context.enable()
        self.addCleanup(self.context.disable)
        Route.objects.create(store=self.first, telegram_id=self.identity)
        self.client = Client()

    def proof(self, *, time_offset=0):
        data = {"auth_date": str(int(time.time()) + time_offset), "query_id": uuid4().hex,
                "user": json.dumps({"id": self.identity})}
        key = hmac.digest(b"WebAppData", b"synthetic-gateway-tests", hashlib.sha256)
        data["hash"] = hmac.new(key, "\n".join(f"{k}={v}" for k, v in sorted(data.items())).encode(), hashlib.sha256).hexdigest()
        return urlencode(data)

    def command(self, action, store, data, credential=None):
        return self.client.post("/v1/store/" + action + "/", data, content_type="application/json",
                                headers={"X-Modzone-Store": str(store),
                                         "Authorization": "Bearer " + (credential or self.credentials[store])})

    def issue(self, proof):
        return self.command("issue", self.first, {"init_data": proof, "origin": self.origins[self.first], "audience": "seller"})

    def test_replay_expiry_origin_audience_and_cross_store(self):
        proof = self.proof()
        issued = self.issue(proof)
        self.assertEqual(issued.status_code, 200)
        self.assertEqual(self.issue(proof).status_code, 403)
        self.assertEqual(self.issue(self.proof(time_offset=-600)).status_code, 403)
        ticket = issued.json()["ticket"]
        payload = {"ticket": ticket, "origin": self.origins[self.first], "audience": "seller"}
        self.assertEqual(self.command("redeem", self.second, {**payload, "origin": self.origins[self.second]}).status_code, 403)
        self.assertEqual(self.command("redeem", self.first, {**payload, "audience": "link"}).status_code, 403)
        self.assertEqual(self.command("redeem", self.first, payload, self.credentials[self.second]).status_code, 403)
        self.assertEqual(self.command("redeem", self.first, payload).json()["telegram_id"], self.identity)
        self.assertEqual(self.command("redeem", self.first, payload).status_code, 403)
        raw = self.issue(self.proof()).json()["ticket"]
        Ticket.objects.filter(digest=digest(raw)).update(expires_at=timezone.now())
        self.assertEqual(self.command("redeem", self.first, {**payload, "ticket": raw}).status_code, 403)

    def test_recipient_routing_deduplication_and_revocation(self):
        payload = {"order": 1, "telegram_id": self.identity}
        self.assertEqual(self.command("notify", self.second, payload).status_code, 403)
        self.assertEqual(self.command("notify", self.first, payload).json(), {"duplicate": False})
        self.assertEqual(self.command("notify", self.first, payload).json(), {"duplicate": True})
        self.assertEqual(self.command("route", self.first, {"telegram_id": self.identity, "enabled": False}).status_code, 200)
        self.assertEqual(self.command("notify", self.first, payload).status_code, 403)
        self.assertEqual(self.issue(self.proof()).status_code, 403)

    @patch("seller_gateway.views.store_summary", return_value={"active_orders": 4})
    def test_webhook_requires_secret_and_only_routes_private_authorized_stores(self, summary):
        update = {"update_id": 222, "message": {"from": {"id": self.identity},
                  "chat": {"id": self.identity, "type": "private"}, "text": "/start"}}
        path = "/v1/webhook/"
        self.assertEqual(self.client.post(path, update, content_type="application/json").status_code, 403)
        headers = {"X-Telegram-Bot-Api-Secret-Token": "synthetic-webhook-tests"}
        first = self.client.post(path, update, content_type="application/json", headers=headers)
        self.assertEqual(first.status_code, 200)
        buttons = first.json()["action"]["reply_markup"]["inline_keyboard"]
        self.assertEqual([row[0]["web_app"]["url"] for row in buttons], [self.origins[self.first] + "/"])
        self.assertTrue(self.client.post(path, update, content_type="application/json", headers=headers).json()["duplicate"])
        summary.return_value = None
        update["update_id"] += 1
        revoked = self.client.post(path, update, content_type="application/json", headers=headers).json()
        self.assertEqual(revoked["action"]["reply_markup"]["inline_keyboard"], [])
