from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import uuid4

from django.contrib.auth.models import User
from django.db import connection, connections, transaction
from django.test import TestCase, TransactionTestCase

from store.models import Order, OrderEvent, OrderNotification, StoreSettings
from store.services.checkout import OrderError, place_order
from store.services.order_lifecycle import manage_order
from store.tests.test_checkout_orders import payload, setup_catalog


def transfer_setup():
    _, variant, buyer = setup_catalog()
    seller = User.objects.create_superuser("seller", "", "fixture")
    StoreSettings.objects.update(
        transfer_enabled=True, transfer_instructions="Fixture instructions",
        delivery_mode="free", coverage="Fixture zone",
    )
    return variant, buyer, seller


class PaidOrderCancellationTests(TestCase):
    def setUp(self):
        self.variant, self.buyer, self.seller = transfer_setup()

    def place_transfer(self, quantity=2, **kwargs):
        data = payload(self.variant, quantity, payment_method="transfer", **kwargs)
        return place_order(self.buyer, uuid4(), data)[0]

    def assert_order_state(self, order, status, payment, stock, *, restored=False):
        order.refresh_from_db()
        self.variant.refresh_from_db()
        self.assertEqual(order.status, status)
        self.assertEqual(order.payment_status, payment)
        self.assertEqual(self.variant.stock_qty, stock)
        self.assertEqual(order.stock_restored, restored)

    def test_paid_cancellation_is_rejected_without_side_effects(self):
        profile = self.buyer.telegram_profile
        profile.can_message = profile.notify_status = True
        profile.save()
        order = self.place_transfer()
        manage_order(order.pk, self.seller, "verify_payment", payment_reference="fixture-bank")
        events = set(OrderEvent.objects.filter(order=order).values_list("pk", flat=True))
        queue = set(OrderNotification.objects.filter(event__order=order).values_list("pk", flat=True))
        self.assertTrue(queue)

        with self.assertRaisesMessage(OrderError, "paid_order_cancellation_forbidden"):
            manage_order(order.pk, self.seller, "cancelled")
        with self.assertRaisesMessage(OrderError, "invalid_transition"):
            manage_order(order.pk, self.seller, "unpaid")
        with self.assertRaisesMessage(OrderError, "forbidden"):
            manage_order(order.pk, self.buyer, "cancelled")

        self.assert_order_state(order, "created", "verified", 1)
        self.assertSetEqual(set(OrderEvent.objects.filter(order=order).values_list("pk", flat=True)), events)
        self.assertSetEqual(set(OrderNotification.objects.filter(event__order=order).values_list("pk", flat=True)), queue)

    def test_admin_rejects_paid_cancellation_and_payment_override(self):
        order = self.place_transfer()
        self.client.force_login(self.seller)
        url = f"/admin/store/order/{order.pk}/operations/"
        self.assertContains(self.client.get(url), 'value="cancelled"')
        self.assertEqual(self.client.post(url, {"operation": "verify_payment", "payment_reference": "fixture-bank"}).status_code, 302)
        self.assertEqual(self.client.post(url, {"operation": "cancelled", "payment_status": "unpaid"}).status_code, 200)
        self.assertNotContains(self.client.get(url), 'value="cancelled"')
        self.assertEqual(self.client.post(f"/admin/store/order/{order.pk}/change/", {
            "status": "cancelled", "payment_status": "unpaid",
        }).status_code, 405)
        self.assert_order_state(order, "created", "verified", 1)
        self.assertFalse(OrderEvent.objects.filter(order=order, kind="cancelled").exists())

    def test_unpaid_admin_cancellation_restores_once_and_blocks_late_verification(self):
        order = self.place_transfer()
        self.client.force_login(self.seller)
        url = f"/admin/store/order/{order.pk}/operations/"
        self.assertEqual(self.client.post(url, {"operation": "cancelled"}).status_code, 302)
        manage_order(order.pk, self.seller, "cancelled")
        with self.assertRaisesMessage(OrderError, "payment_not_verifiable"):
            manage_order(order.pk, self.seller, "verify_payment")
        self.assert_order_state(order, "cancelled", "unpaid", 3, restored=True)
        self.assertEqual(OrderEvent.objects.filter(order=order, kind="cancelled").count(), 1)
        self.assertFalse(OrderEvent.objects.filter(order=order, kind="verify_payment").exists())

    def test_paid_pickup_and_delivery_can_complete(self):
        pickup = self.place_transfer(1)
        delivery = self.place_transfer(1, fulfillment="delivery", address="Fixture", delivery_zone="Fixture zone")
        for order, actions in (
            (pickup, ("confirmed", "preparing", "delivered")),
            (delivery, ("confirmed", "preparing", "dispatched", "delivered")),
        ):
            with self.subTest(fulfillment=order.fulfillment):
                for action in ("verify_payment", *actions):
                    manage_order(order.pk, self.seller, action, payment_reference=f"fixture-{order.pk}")
                self.assert_order_state(order, "delivered", "verified", 1)

    def test_paid_delivery_failure_and_refusal_preserve_payment(self):
        for status in ("failed", "refused"):
            with self.subTest(status=status):
                order = self.place_transfer(fulfillment="delivery", address="Fixture", delivery_zone="Fixture zone")
                for action in ("verify_payment", "confirmed", "preparing", "dispatched"):
                    manage_order(order.pk, self.seller, action, payment_reference=f"fixture-{order.pk}")
                manage_order(order.pk, self.seller, status, note="Fixture reason")
                self.assert_order_state(order, status, "verified", 1)
                manage_order(order.pk, self.seller, "restock_return", sellable_return=True)
                manage_order(order.pk, self.seller, "restock_return", sellable_return=True)
                self.assert_order_state(order, status, "verified", 3, restored=True)
                self.assertEqual(OrderEvent.objects.filter(order=order, kind="restock_return").count(), 1)


class PaidOrderCancellationRaceTests(TransactionTestCase):
    def assert_race(self, first, second, expected_error, status, payment, stock):
        variant, buyer, seller = transfer_setup()
        order, _ = place_order(buyer, uuid4(), payload(variant, 1, payment_method="transfer"))
        competing_lock_requested = Event()

        def observe_lock(execute, sql, params, many, context):
            if 'FROM "store_order"' in sql and "FOR UPDATE" in sql:
                competing_lock_requested.set()
            return execute(sql, params, many, context)

        def compete():
            try:
                with connection.execute_wrapper(observe_lock), connection.cursor() as cursor:
                    cursor.execute("SET lock_timeout = '10s'")
                    try:
                        manage_order(order.pk, seller, second)
                    except OrderError as error:
                        return error.code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=1) as executor:
            with transaction.atomic():
                # Control the winner while the other connection reaches its row lock.
                Order.objects.select_for_update().get(pk=order.pk)
                result = executor.submit(compete)
                self.assertTrue(competing_lock_requested.wait(timeout=5))
                manage_order(order.pk, seller, first, payment_reference="fixture-bank")
            self.assertEqual(result.result(timeout=10), expected_error)

        order.refresh_from_db()
        variant.refresh_from_db()
        self.assertEqual((order.status, order.payment_status, variant.stock_qty), (status, payment, stock))
        self.assertEqual(order.stock_restored, status == "cancelled")
        kinds = OrderEvent.objects.filter(order=order, kind__in=(first, second)).values_list("kind", flat=True)
        self.assertCountEqual(kinds, [first])

    def test_payment_confirmation_wins(self):
        self.assert_race("verify_payment", "cancelled", "paid_order_cancellation_forbidden", "created", "verified", 2)

    def test_cancellation_wins(self):
        self.assert_race("cancelled", "verify_payment", "payment_not_verifiable", "cancelled", "unpaid", 3)
