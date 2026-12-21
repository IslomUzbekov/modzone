from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from store.models import SellerTelegramLink
from store.services.store_roles import provision_roles, set_staff_roles
from store.tests.test_seller_api import PREFIX, staff


@override_settings(
    MODZONE_SELLER_ORIGIN="https://testserver",
    SYNTHETIC_STORE=True,
    MODZONE_SELLER_GATEWAY="https://gateway.test",
    MODZONE_SELLER_GATEWAY_CREDENTIAL="synthetic-" + "x" * 32,
)
class SellerTelegramTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        provision_roles()
        cls.owner, cls.manager = staff("owner"), staff("manager")

    def setUp(self):
        self.client = APIClient(enforce_csrf_checks=True)

    def login_at_seller_origin(self, employee):
        csrf = self.client.get(PREFIX + "session/", secure=True).data["csrf_token"]
        response = self.client.post(PREFIX + "login/", {"username": employee.username, "password": "synthetic-test-password"},
                                    secure=True, format="json", HTTP_ORIGIN="https://testserver", HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(response.status_code, 200)
        return {"secure": True, "format": "json", "HTTP_ORIGIN": "https://testserver",
                "HTTP_X_CSRFTOKEN": response.data["csrf_token"]}

    @patch("store.views.seller_telegram.gateway_command")
    def test_invitation_is_bound_and_single_use(self, gateway):
        gateway.side_effect = lambda action, payload: (
            {"ticket": "A" * 43} if action == "issue" else {"telegram_id": 9981} if action == "redeem" else {}
        )
        owner = self.login_at_seller_origin(self.owner)
        response = self.client.post(PREFIX + f"staff/{self.manager.pk}/telegram-invitation/", {}, **owner)
        self.assertEqual(response.status_code, 201)
        data = {"invitation": response.data["invitation"], "init_data": "signed-by-gateway-fixture"}
        self.assertEqual(self.client.post(PREFIX + "telegram/link/", data, **owner).status_code, 403)
        manager = self.login_at_seller_origin(self.manager)
        self.assertEqual(self.client.post(PREFIX + "telegram/link/", data, **manager).status_code, 200)
        self.assertEqual(self.client.post(PREFIX + "telegram/link/", data, **manager).status_code, 403)
        self.assertEqual(SellerTelegramLink.objects.get(employee=self.manager).telegram_id, 9981)

    @patch("store.views.seller_telegram.verify_identity", return_value=9981)
    def test_revoked_employee_cannot_exchange_valid_ticket(self, verify):
        SellerTelegramLink.objects.create(employee=self.manager, telegram_id=9981)
        self.assertEqual(self.client.get(PREFIX + "session/").status_code, 404)
        csrf = self.client.get(PREFIX + "session/", secure=True).data["csrf_token"]
        headers = {"secure": True, "format": "json", "HTTP_ORIGIN": "https://testserver", "HTTP_X_CSRFTOKEN": csrf}
        self.assertEqual(self.client.post(PREFIX + "telegram/login/", {"init_data": "mock"}, **headers).status_code, 200)
        set_staff_roles(self.manager.pk, self.owner, ["manager"], False)
        self.assertEqual(self.client.get(PREFIX + "orders/", secure=True).status_code, 401)
        headers["HTTP_X_CSRFTOKEN"] = self.client.get(PREFIX + "session/", secure=True).data["csrf_token"]
        self.assertEqual(self.client.post(PREFIX + "telegram/login/", {"init_data": "mock"}, **headers).status_code, 403)
        self.assertEqual(verify.call_count, 2)
