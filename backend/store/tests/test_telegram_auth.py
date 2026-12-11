import hashlib
import hmac
import json
import time
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlencode, urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from django.contrib.auth.models import User
from django.test import Client, TestCase, override_settings

from store.models import TelegramProfile

TOKEN = "fixture-only"
CALLBACK = "https://store.example/api/auth/oidc/callback/"


def signed_data(identifier=100, age=0, query_id="fixture"):
    params = {
        "query_id": query_id,
        "auth_date": str(int(time.time()) - age),
        "user": json.dumps({"id": identifier, "first_name": "Buyer"}),
    }
    key = hmac.digest(b"WebAppData", TOKEN.encode(), "sha256")
    digest = hmac.new(key, "\n".join(f"{k}={v}" for k, v in sorted(params.items())).encode(), hashlib.sha256)
    return urlencode({**params, "hash": digest.hexdigest()})


@override_settings(TELEGRAM_BOT_TOKEN=TOKEN, TELEGRAM_OIDC_CLIENT_ID="123",
                   TELEGRAM_OIDC_CLIENT_SECRET="fixture", TELEGRAM_OIDC_REDIRECT_URI=CALLBACK)
class TelegramAuthTests(TestCase):
    def post(self, path, data=None, client=None, csrf=True):
        client = client or self.client
        headers = {}
        if csrf:
            headers["HTTP_X_CSRFTOKEN"] = client.get("/api/auth/session/").json()["csrf"]
        return client.post("/api/auth/" + path, data=data or {}, content_type="application/json", **headers)

    def test_mini_login_csrf_replay_logout_and_identity_link(self):
        client = Client(enforce_csrf_checks=True)
        raw = signed_data()
        self.assertEqual(self.post("telegram/", {"init_data": raw}, client, False).status_code, 403)
        self.assertEqual(self.post("telegram/", {"init_data": raw}, client).status_code, 200)
        self.assertEqual(client.get("/api/auth/session/").json()["user"], {"name": "Buyer"})
        self.assertEqual(self.post("telegram/", {"init_data": raw}, client).status_code, 200)
        self.assertEqual(self.post("telegram/", {"init_data": signed_data(101)}, client).status_code, 400)
        self.assertEqual(self.post("logout/", client=client, csrf=False).status_code, 403)
        self.assertEqual(self.post("logout/", client=client).status_code, 200)
        self.assertIsNone(client.get("/api/auth/session/").json()["user"])
        self.assertEqual(self.post("telegram/", {"init_data": raw}, client).status_code, 400)
        later = signed_data(query_id="fresh-launch")
        self.assertEqual(self.post("telegram/", {"init_data": later}, client).status_code, 200)
        self.assertEqual(TelegramProfile.objects.count(), 1)

    def test_invalid_tampered_expired_and_duplicate_init_data(self):
        raw = signed_data()
        for value in ("", raw.replace("Buyer", "Admin"), signed_data(age=301), raw + "&auth_date=1"):
            self.assertEqual(self.post("telegram/", {"init_data": value}).status_code, 400)
        self.assertEqual(User.objects.count(), 0)

    def test_oidc_return_path_is_restricted_to_protected_storefront_routes(self):
        self.post("oidc/start/", {"return_to": "/profile"})
        self.assertEqual(self.client.session["telegram_oidc"]["return_to"], "/profile")
        self.post("oidc/start/", {"return_to": "//foreign.example/profile"})
        self.assertEqual(self.client.session["telegram_oidc"]["return_to"], "/checkout")

    def test_oidc_state_pkce_signed_claims_and_linked_mini_identity(self):
        self.post("telegram/", {"init_data": signed_data()})
        self.post("logout/")
        start = self.post("oidc/start/").json()["url"]
        query = parse_qs(urlsplit(start).query)
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertEqual(query["redirect_uri"], [CALLBACK])
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        now = int(time.time())
        claims = {
            "iss": "https://oauth.telegram.org", "aud": "123", "sub": "fixture-subject",
            "iat": now, "exp": now + 60, "nonce": query["nonce"][0], "id": 100,
        }
        with patch("store.views.telegram_auth.jwks.get_signing_key_from_jwt", return_value=SimpleNamespace(key=key.public_key())), patch(
            "store.views.telegram_auth.exchange_code", return_value=jwt.encode(claims, key, algorithm="RS256"),
        ) as exchange:
            response = self.client.get("/api/auth/oidc/callback/", {"state": query["state"][0], "code": "fixture"})
            self.assertEqual(response.url, "/checkout")
            self.assertEqual(len(exchange.call_args.args[1]) >= 43, True)
            self.assertEqual(TelegramProfile.objects.get().browser_subject, "fixture-subject")
            self.assertEqual(User.objects.count(), 1)
            response = self.client.get("/api/auth/oidc/callback/", {"state": query["state"][0], "code": "fixture"})
            self.assertEqual(response.url, "/checkout?login=failed")
            exchange.assert_called_once()
        self.post("logout/")
        for invalid in ({"aud": "999"}, {"iss": "https://example.test"}, {"nonce": "wrong"}, {"exp": now - 1}, {}):
            query = parse_qs(urlsplit(self.post("oidc/start/").json()["url"]).query)
            signed = jwt.encode(
                {**claims, "nonce": query["nonce"][0], **invalid},
                key if invalid else rsa.generate_private_key(public_exponent=65537, key_size=2048),
                algorithm="RS256",
            )
            with patch("store.views.telegram_auth.jwks.get_signing_key_from_jwt", return_value=SimpleNamespace(key=key.public_key())), patch(
                "store.views.telegram_auth.exchange_code", return_value=signed,
            ):
                response = self.client.get("/api/auth/oidc/callback/", {"state": query["state"][0], "code": "fixture"})
                self.assertEqual(response.url, "/checkout?login=failed")
                self.assertIsNone(self.client.get("/api/auth/session/").json()["user"])
