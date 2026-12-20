from logging import LogRecord
from uuid import uuid4

from django.contrib.auth.models import Permission, User
from django.db.models.deletion import ProtectedError
from django.test import TestCase

from config.request_logging import RequestQueryFilter
from store.models import OrderEvent, StoreSettings, TelegramProfile
from store.services.checkout import OrderError, place_order
from store.services.customer_data import anonymize_customer
from store.services.order_lifecycle import manage_order
from store.services.refunds import manage_refund
from store.tests.test_checkout_orders import payload, setup_catalog


class CustomerDataTests(TestCase):
    def setUp(self):
        _, self.variant, self.buyer = setup_catalog()
        self.staff = User.objects.create_user("privacy-operator", is_staff=True)
        self.staff.user_permissions.add(Permission.objects.get(codename="anonymize_customer"))
        self.operator = User.objects.create_superuser("fulfillment")
        self.order, _ = place_order(self.buyer, uuid4(), payload(self.variant, comment="Customer fixture"))

    def test_deletion_and_active_orders_are_protected(self):
        with self.assertRaises(ProtectedError):
            self.buyer.delete()
        with self.assertRaisesMessage(OrderError, "customer_orders_unsettled"):
            anonymize_customer(self.order.user_id, self.staff, "customer_request")
        self.order.refresh_from_db()
        self.assertEqual(self.order.comment, "Customer fixture")

    def test_anonymization_revokes_sessions_but_preserves_order_and_audit(self):
        buyer_id = self.order.user_id
        self.client.force_login(self.buyer)
        self.assertEqual(self.client.get(f"/api/orders/{self.order.pk}/").status_code, 200)
        manage_order(self.order.pk, self.operator, "cancelled")
        initial_total = self.order.total_price
        anonymize_customer(buyer_id, self.staff, "customer_request")
        self.assertEqual(self.client.get(f"/api/orders/{self.order.pk}/").status_code, 403)
        self.order.refresh_from_db()
        self.assertEqual((self.order.user_id, self.order.total_price, self.order.phone, self.order.comment),
                         (buyer_id, initial_total, "", ""))
        self.assertTrue(OrderEvent.objects.filter(order=self.order, kind="cancelled").exists())
        self.assertFalse(User.objects.get(pk=buyer_id).is_active)
        self.assertIsNone(TelegramProfile.objects.get(user_id=buyer_id).telegram_id)
        new_customer = User.objects.create_user("new-fixture")
        TelegramProfile.objects.create(user=new_customer, telegram_id=123456)
        self.client.force_login(new_customer)
        self.assertEqual(self.client.get(f"/api/orders/{self.order.pk}/").status_code, 404)
        with self.assertRaisesMessage(OrderError, "customer_inactive"):
            place_order(self.buyer, uuid4(), payload(self.variant))

    def test_sensitive_order_fields_are_hidden_without_contact_permission(self):
        staff = User.objects.create_user("ordinary", is_staff=True)
        staff.user_permissions.add(Permission.objects.get(codename="change_order"))
        self.client.force_login(staff)
        self.assertNotContains(self.client.get(f"/admin/store/order/{self.order.pk}/change/"), self.order.phone)
        self.assertEqual(self.client.post(f"/admin/auth/user/{self.buyer.pk}/anonymize/", {"reason": "Fixture"}).status_code, 403)

    def test_open_refund_blocks_anonymization(self):
        StoreSettings.objects.update(transfer_enabled=True, transfer_instructions="Fixture")
        order, _ = place_order(self.buyer, uuid4(), payload(self.variant, 1, payment_method="transfer"))
        manage_order(order.pk, self.operator, "verify_payment", payment_reference="fixture-privacy")
        self.operator.user_permissions.add(Permission.objects.get(codename="request_refund"))
        manage_refund(order.pk, self.operator, "request", uuid4(), reason="Fixture")
        manage_order(self.order.pk, self.operator, "cancelled")
        with self.assertRaisesMessage(OrderError, "customer_orders_unsettled"):
            anonymize_customer(self.buyer.pk, self.staff, "customer_request")
        self.assertTrue(User.objects.get(pk=self.buyer.pk).is_active)

    def test_application_access_log_removes_callback_and_search_parameters(self):
        message = "GET /api/auth/oidc/callback/?code=sample&state=sample HTTP/1.1"
        record = LogRecord("django.server", 20, "", 0, '"%s" %s %s', (message, 302, 0), None)
        self.assertTrue(RequestQueryFilter().filter(record))
        self.assertEqual(record.getMessage(), '"GET /api/auth/oidc/callback/ HTTP/1.1" 302 0')
