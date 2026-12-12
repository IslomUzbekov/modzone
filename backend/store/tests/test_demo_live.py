from django.conf import settings
from django.test import Client, TestCase, override_settings

from store.models import TelegramProfile, User
from store.services.notification_delivery import dispatch_one
from store.tests.test_telegram_auth import TOKEN, signed_data


@override_settings(
    DEBUG=False, ROOT_URLCONF="config.demo_live_urls",
    MIDDLEWARE=["config.demo_access.NgrokHTTPS", *settings.MIDDLEWARE, "config.demo_access.TelegramDemoAccess"],
    ALLOWED_HOSTS=["demo.ngrok-free.app"],
    CSRF_TRUSTED_ORIGINS=["https://demo.ngrok-free.app"],
    SECURE_PROXY_SSL_HEADER=("MODZONE_PROXY_SCHEME", "https"),
    SESSION_COOKIE_SECURE=True, CSRF_COOKIE_SECURE=True,
    SESSION_COOKIE_NAME="__Host-modzone_demo_session", CSRF_COOKIE_NAME="__Host-modzone_demo_csrf",
    TELEGRAM_BOT_TOKEN=TOKEN, MODZONE_DEMO_TELEGRAM_IDS=frozenset({100}), MODZONE_DEMO_NOTIFY=False,
)
class LiveDemoTests(TestCase):
    def setUp(self):
        self.browser = Client(enforce_csrf_checks=True, HTTP_HOST="demo.ngrok-free.app",
                              HTTP_X_FORWARDED_PROTO="https")

    def test_unauthenticated_routes_and_wrong_origin_are_rejected(self):
        for path in ("/admin/", "/django-static/admin/css/base.css", "/api/auth/oidc/start/", "/fixture/"):
            self.assertEqual(self.browser.get(path).status_code, 404)
        for path in ("/api/products/", "/api/storefront/", "/api/orders/", "/media/demo19b/pexels-1.webp"):
            self.assertEqual(self.browser.get(path).status_code, 403)
        self.assertEqual(self.browser.get("/api/auth/session/", HTTP_X_FORWARDED_PROTO="").status_code, 404)
        self.assertEqual(self.browser.get("/api/auth/session/", REMOTE_ADDR="192.0.2.7").status_code, 404)
        self.assertEqual(self.browser.get("/api/auth/session/", HTTP_HOST="wrong.example").status_code, 400)
        self.assertEqual(self.browser.get("/api/auth/session/", HTTP_X_FORWARDED_PROTO="https, http").status_code, 404)
        self.assertEqual(self.browser.get("/api/auth/session/", HTTP_X_FORWARDED_PROTO="http, https").status_code, 200)
        csrf = self.browser.get("/api/auth/session/").json()["csrf"]
        self.assertEqual(self.login(signed_data(), csrf, "https://wrong.example").status_code, 403)
        self.assertEqual(self.login(signed_data(), "").status_code, 403)
        self.assertFalse(User.objects.exists())

    def login(self, raw, csrf, origin="https://demo.ngrok-free.app"):
        return self.browser.post("/api/auth/telegram/", {"init_data": raw}, content_type="application/json",
                                 HTTP_ORIGIN=origin, HTTP_X_CSRFTOKEN=csrf)

    def test_allowlist_requires_valid_signed_init_data_and_applies_to_existing_sessions(self):
        csrf_response = self.browser.get("/api/auth/session/")
        csrf = csrf_response.json()["csrf"]
        self.assertTrue(csrf_response.cookies["__Host-modzone_demo_csrf"]["secure"])
        self.assertEqual(self.login(signed_data(101), csrf).status_code, 403)
        self.assertEqual(self.login(signed_data(age=301), csrf).status_code, 400)
        self.assertEqual(self.login(signed_data().replace("Buyer", "Other"), csrf).status_code, 400)
        self.assertFalse(User.objects.exists())
        result = self.login(signed_data(), csrf)
        self.assertEqual(result.status_code, 200)
        cookie = result.cookies["__Host-modzone_demo_session"]
        self.assertTrue(cookie["secure"])
        self.assertTrue(cookie["httponly"])
        self.assertEqual(cookie["path"], "/")
        self.assertEqual(self.browser.get("/api/products/").status_code, 200)
        self.assertEqual(self.browser.get("/api/auth/session/").json()["user"], {"name": "Buyer"})
        self.assertEqual(TelegramProfile.objects.count(), 1)
        with self.settings(MODZONE_DEMO_TELEGRAM_IDS=frozenset()):
            self.assertEqual(self.browser.get("/api/orders/").status_code, 403)
            self.assertIsNone(self.browser.get("/api/auth/session/").json()["user"])

    def test_demo_dispatch_is_opt_in(self):
        from unittest.mock import patch

        with patch("store.services.notification_delivery._claim") as claim:
            self.assertFalse(dispatch_one())
        claim.assert_not_called()
