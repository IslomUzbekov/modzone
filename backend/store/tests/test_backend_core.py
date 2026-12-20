from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from django.contrib.auth.models import User
from django.db import connections
from django.test import Client, TestCase, TransactionTestCase, override_settings

from store.models import CustomerAnonymization, Order, TelegramProfile
from store.services.checkout import OrderError, place_order
from store.services.customer_data import anonymize_customer
from store.services.order_lifecycle import manage_order
from store.services.store_roles import provision_roles, set_staff_roles
from store.tests.test_checkout_orders import payload, setup_catalog
from store.tests.test_telegram_auth import TOKEN, signed_data


@override_settings(TELEGRAM_BOT_TOKEN=TOKEN)
class BackendCoreTests(TestCase):
    @staticmethod
    def mini_login(client, init_data):
        csrf = client.get("/api/auth/session/").json()["csrf"]
        return client.post("/api/auth/telegram/", {"init_data": init_data},
                           content_type="application/json", HTTP_X_CSRFTOKEN=csrf)

    def test_telegram_reconnect_cannot_restore_anonymized_order_access(self):
        _, variant, buyer = setup_catalog()
        staff = User.objects.create_superuser("operator")
        order, _ = place_order(buyer, uuid4(), payload(variant))
        manage_order(order.pk, staff, "cancelled")
        old = Client(enforce_csrf_checks=True)
        proof = signed_data(123456, query_id="initial")
        self.assertEqual(self.mini_login(old, proof).status_code, 200)
        self.assertEqual(old.get(f"/api/orders/{order.pk}/").status_code, 200)

        anonymize_customer(buyer.pk, staff, "customer_request")
        self.assertEqual(old.get(f"/api/orders/{order.pk}/").status_code, 403)
        new = Client(enforce_csrf_checks=True)
        self.assertEqual(self.mini_login(new, proof).status_code, 400)
        self.assertFalse(TelegramProfile.objects.filter(telegram_id=123456).exists())
        self.assertEqual(self.mini_login(new, signed_data(123456, query_id="new")).status_code, 200)
        self.assertNotEqual(TelegramProfile.objects.get(telegram_id=123456).user_id, buyer.pk)
        self.assertEqual(new.get(f"/api/orders/{order.pk}/").status_code, 404)

    def test_platform_audit_access_excludes_order_data(self):
        provision_roles()
        _, variant, buyer = setup_catalog()
        order, _ = place_order(buyer, uuid4(), payload(variant))
        staff = User.objects.create_superuser("bootstrap")
        platform = User.objects.create_user("platform", is_staff=True)
        set_staff_roles(platform.pk, staff, ("platform",), True)
        self.client.force_login(platform)
        self.assertEqual(self.client.get("/admin/store/rolechange/").status_code, 200)
        self.assertEqual(self.client.get(f"/admin/store/order/{order.pk}/change/").status_code, 403)
        self.assertEqual(self.client.get("/admin/store/order/financial-report/").status_code, 403)


class CustomerCheckoutRaceTests(TransactionTestCase):
    def test_anonymization_and_checkout_serialize_on_customer(self):
        _, variant, buyer = setup_catalog()
        staff = User.objects.create_superuser("operator")
        barrier = Barrier(2)

        def run(action):
            try:
                barrier.wait(timeout=10)
                if action == "checkout":
                    place_order(buyer, uuid4(), payload(variant, 1))
                else:
                    anonymize_customer(buyer.pk, staff, "customer_request")
                return action
            except OrderError as error:
                return error.code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(run, ("checkout", "anonymize")))
        buyer.refresh_from_db()
        variant.refresh_from_db()
        if buyer.is_active:
            self.assertEqual(results, ["checkout", "customer_orders_unsettled"])
            self.assertEqual(variant.stock_qty, 2)
            self.assertEqual(Order.objects.filter(user=buyer).count(), 1)
            self.assertFalse(CustomerAnonymization.objects.filter(customer=buyer).exists())
        else:
            self.assertEqual(results, ["customer_inactive", "anonymize"])
            self.assertEqual(variant.stock_qty, 3)
            self.assertFalse(Order.objects.filter(user=buyer).exists())
            self.assertTrue(CustomerAnonymization.objects.filter(customer=buyer).exists())
