from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from io import StringIO
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import User
from django.core.management import call_command
from django.db import close_old_connections, connections
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from store.models import Category, Order, OrderEvent, OrderNotification, Product, ProductVariant, StoreSettings, TelegramProfile
from store.services.checkout import OrderError, place_order
from store.services.notification_delivery import dispatch_one
from store.services.order_lifecycle import manage_order


def setup_catalog(stock=3):
    category = Category.objects.create(name="Clothes", slug="clothes")
    product = Product.objects.create(name="Shirt", category=category, is_published=True)
    variant = ProductVariant.objects.create(product=product, sku="TEST-SHIRT", price=Decimal("12.35"), stock_qty=stock,
                                           color="White", size="M")
    buyer = User.objects.create_user("buyer")
    TelegramProfile.objects.create(user=buyer, telegram_id=123456)
    StoreSettings.objects.create(pickup_enabled=True, pickup_details="Fixture pickup")
    return product, variant, buyer


def payload(variant, quantity=2, **kwargs):
    return {
        "customer_name": "Fixture Buyer", "phone": "+998901234567", "fulfillment": "pickup",
        "address": "", "comment": "", "payment_method": "cash", "language": "ru", "delivery_zone": "",
        "items": [{"variant_id": variant.pk, "quantity": quantity}],
        "expected_subtotal": variant.price * quantity, "expected_delivery_fee": Decimal(0), **kwargs,
    }


class CheckoutTests(TestCase):
    def setUp(self):
        self.product, self.variant, self.buyer = setup_catalog()

    def test_session_csrf_idempotency_server_prices_and_private_history(self):
        client = APIClient(enforce_csrf_checks=True)
        key = str(uuid4())
        data = payload(self.variant, price="0.01", user_id=999)
        self.assertEqual(client.post("/api/orders/", data, format="json").status_code, 403)
        client.force_login(self.buyer)
        self.assertEqual(client.post("/api/orders/", data, format="json", HTTP_IDEMPOTENCY_KEY=key).status_code, 403)
        csrf = client.get("/api/auth/session/").json()["csrf"]

        def post(data):
            return client.post("/api/orders/", data, format="json", HTTP_IDEMPOTENCY_KEY=key, HTTP_X_CSRFTOKEN=csrf)
        result = post(data)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json()["total"], "24.70")
        self.assertEqual(result.json()["payment_status"], "unpaid")
        self.assertEqual(post(data).status_code, 200)
        self.assertEqual(post({**data, "customer_name": "Another"}).json()["code"], "idempotency_conflict")
        order = Order.objects.get()
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 1)
        self.product.name = "New name"
        self.product.save()
        self.assertEqual(order.items.get().product_name, "Shirt")
        self.assertEqual(order.items.get().price, Decimal("12.35"))
        other = User.objects.create_user("other")
        TelegramProfile.objects.create(user=other, telegram_id=999)
        client.force_login(other)
        self.assertEqual(client.get(f"/api/orders/{order.pk}/").status_code, 404)
        self.assertEqual(client.get("/api/orders/").json(), [])
        receipt_url = "/api/orders/receipt/"
        self.assertEqual(client.get(receipt_url, HTTP_IDEMPOTENCY_KEY=str(order.idempotency_key)).status_code, 404)
        client.force_login(order.user)
        self.assertEqual(client.get(receipt_url).status_code, 400)
        receipt = client.get(receipt_url, HTTP_IDEMPOTENCY_KEY=str(order.idempotency_key))
        self.assertEqual(receipt.status_code, 200)
        self.assertEqual(receipt.json()["id"], order.pk)


    def test_stale_product_admin_form_cannot_undo_reserved_stock(self):
        staff = User.objects.create_superuser("seller", "", "fixture")
        self.client.force_login(staff)
        url = f"/admin/store/product/{self.product.pk}/change/"
        self.assertContains(self.client.get(url), 'name="variants-0-stock_at_load"')
        place_order(self.buyer, uuid4(), payload(self.variant))
        data = {
            "name": self.product.name, "category": self.product.category_id, "is_published": "on",
            "variants-TOTAL_FORMS": "1", "variants-INITIAL_FORMS": "1",
            "variants-0-id": self.variant.pk, "variants-0-size": self.variant.size,
            "variants-0-color": self.variant.color, "variants-0-sku": self.variant.sku,
            "variants-0-price": "20.00", "variants-0-is_active": "on",
            "variants-0-stock_qty": "3", "variants-0-stock_at_load": "3",
            "images-TOTAL_FORMS": "0", "images-INITIAL_FORMS": "0",
            "_save": "Save",
        }
        response = self.client.post(url, data)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 1)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Остаток изменился")
        data.update({"variants-0-stock_qty": "2", "variants-0-stock_at_load": "1"})
        self.assertEqual(self.client.post(url, data).status_code, 302)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 2)

    def test_checkout_rejects_price_and_delivery_fee_changes_before_reserving(self):
        client = APIClient()
        client.force_login(self.buyer)
        data = payload(self.variant, expected_subtotal="24.70", expected_delivery_fee="0.00")
        ProductVariant.objects.filter(pk=self.variant.pk).update(price=Decimal("15.00"))
        key = str(uuid4())
        result = client.post("/api/orders/", data, format="json", HTTP_IDEMPOTENCY_KEY=key)
        self.assertEqual(result.status_code, 409)
        self.assertEqual(result.json()["code"], "quote_changed")
        self.assertFalse(Order.objects.exists())
        StoreSettings.objects.filter(pk=1).update(
            delivery_mode="fixed", coverage="Fixture zone", fixed_fee=Decimal("7.50"),
        )
        data.update(fulfillment="delivery", address="Fixture", delivery_zone="Fixture zone",
                    expected_subtotal="30.00", expected_delivery_fee="5.00")
        result = client.post("/api/orders/", data, format="json", HTTP_IDEMPOTENCY_KEY=key)
        self.assertEqual(result.status_code, 409)
        self.assertEqual(result.json()["code"], "quote_changed")
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 3)
        self.assertFalse(Order.objects.exists())
        result = client.post("/api/orders/", {**data, "expected_delivery_fee": "7.50"},
                             format="json", HTTP_IDEMPOTENCY_KEY=key)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json()["total"], "37.50")
        result = client.post("/api/orders/", {**data, "expected_delivery_fee": "10.00"},
                             format="json", HTTP_IDEMPOTENCY_KEY=key)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["total"], "37.50")

    def test_stock_and_catalog_rejections_roll_back_everything(self):
        other = ProductVariant.objects.create(product=self.product, sku="OUT", color="Blue", price=1, stock_qty=0)
        rows = [*payload(self.variant)["items"], {"variant_id": other.pk, "quantity": 1}]
        with self.assertRaisesMessage(OrderError, "insufficient_stock"):
            place_order(self.buyer, uuid4(), payload(self.variant, items=rows))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 3)
        self.assertFalse(Order.objects.exists())
        ProductVariant.objects.filter(pk=self.variant.pk).update(is_active=False)
        with self.assertRaisesMessage(OrderError, "variant_unavailable"):
            place_order(self.buyer, uuid4(), payload(self.variant))
        ProductVariant.objects.filter(pk=self.variant.pk).update(is_active=True)
        Product.objects.filter(pk=self.product.pk).update(is_published=False)
        with self.assertRaisesMessage(OrderError, "variant_unavailable"):
            place_order(self.buyer, uuid4(), payload(self.variant))

    def test_seller_delivery_choices_zone_and_late_fee(self):
        shop = StoreSettings.objects.get()
        data = payload(self.variant, 1, fulfillment="delivery", address="Fixture address")
        with self.assertRaisesMessage(OrderError, "fulfillment_unavailable"):
            place_order(self.buyer, uuid4(), data)
        shop.delivery_mode, shop.coverage, shop.fixed_fee = "fixed", "Fixture zone", Decimal("7.50")
        shop.save()
        with self.assertRaisesMessage(OrderError, "delivery_zone_changed"):
            place_order(self.buyer, uuid4(), data)
        fixed, _ = place_order(self.buyer, uuid4(), {**data, "delivery_zone": shop.coverage, "expected_delivery_fee": Decimal("7.50")})
        self.assertEqual(fixed.total_price, Decimal("19.85"))
        self.assertEqual(fixed.delivery_terms, shop.coverage)
        shop.delivery_mode = "free"
        shop.save()
        free, _ = place_order(self.buyer, uuid4(), {**data, "delivery_zone": shop.coverage})
        self.assertEqual(free.delivery_fee, 0)
        shop.delivery_mode = "quote"
        shop.save()
        pending, _ = place_order(self.buyer, uuid4(), {**data, "expected_delivery_fee": None})
        self.assertIsNone(pending.total_price)
        staff = User.objects.create_superuser("seller", "", "fixture")
        with self.assertRaisesMessage(OrderError, "delivery_fee_pending"):
            manage_order(pending.pk, staff, Order.Status.CONFIRMED)
        priced = manage_order(pending.pk, staff, "confirm_fee", amount=Decimal("15"))
        self.assertEqual(priced.total_price, Decimal("27.35"))

    def test_manual_transfer_is_opt_in_and_manually_verified(self):
        data = payload(self.variant, payment_method="transfer")
        with self.assertRaisesMessage(OrderError, "payment_unavailable"):
            place_order(self.buyer, uuid4(), data)
        StoreSettings.objects.filter(pk=1).update(transfer_enabled=True, transfer_instructions="Fixture instructions")
        order, _ = place_order(self.buyer, uuid4(), data)
        self.assertEqual(order.payment_status, "unpaid")
        self.assertEqual(order.transfer_instructions, "Fixture instructions")
        self.assertEqual(manage_order(order.pk, User.objects.create_superuser("seller", "", "fixture"),
                                      "verify_payment", payment_reference="fixture-bank").payment_status, "verified")

    def test_order_read_only_admin_post_cannot_write_through_normal_form(self):
        order, _ = place_order(self.buyer, uuid4(), payload(self.variant))
        self.client.force_login(User.objects.create_superuser("seller", "", "fixture"))
        response = self.client.post(f"/admin/store/order/{order.pk}/change/", {
            "items-TOTAL_FORMS": "0", "items-INITIAL_FORMS": "0",
            "events-TOTAL_FORMS": "0", "events-INITIAL_FORMS": "0", "_save": "Save",
        })
        self.assertEqual(response.status_code, 405)

    def test_admin_operation_requires_staff_and_keeps_item_snapshots_read_only(self):
        order, _ = place_order(self.buyer, uuid4(), payload(self.variant))
        url = f"/admin/store/order/{order.pk}/operations/"
        self.client.force_login(self.buyer)
        self.assertEqual(self.client.get(url).status_code, 302)
        staff = User.objects.create_superuser("seller", "", "fixture")
        self.client.force_login(staff)
        self.assertContains(self.client.get(f"/admin/store/order/{order.pk}/change/"), "Действия с заказом")
        self.assertContains(self.client.get(url), "Подтверждён")
        response = self.client.post(url, {"operation": "confirmed"})
        self.assertEqual(response.status_code, 302)
        order.refresh_from_db()
        self.assertEqual(order.status, "confirmed")
        self.assertEqual(order.items.get().price, Decimal("12.35"))

    def test_delivery_refusal_expense_and_return_do_not_modify_customer_total(self):
        StoreSettings.objects.filter(pk=1).update(delivery_mode="free", coverage="Fixture zone")
        order, _ = place_order(self.buyer, uuid4(), payload(
            self.variant, fulfillment="delivery", address="Fixture", delivery_zone="Fixture zone",
        ))
        staff = User.objects.create_superuser("seller", "", "fixture")
        with self.assertRaisesMessage(OrderError, "forbidden"):
            manage_order(order.pk, self.buyer, "confirmed")
        with self.assertRaisesMessage(OrderError, "invalid_transition"):
            manage_order(order.pk, staff, "delivered")
        for action in ("confirmed", "preparing", "dispatched"):
            manage_order(order.pk, staff, action)
        with self.assertRaisesMessage(OrderError, "invalid_transition"):
            manage_order(order.pk, staff, "cancelled")
        manage_order(order.pk, staff, "refused", note="Fixture reason")
        updated = manage_order(order.pk, staff, "record_expense", amount=Decimal("11"), note="Fixture courier fee")
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 1)
        self.assertEqual(updated.delivery_expense, 11)
        self.assertEqual(updated.total_price, order.total_price)
        self.assertEqual(updated.payment_status, "unpaid")
        manage_order(order.pk, staff, "restock_return", sellable_return=True)
        manage_order(order.pk, staff, "restock_return", sellable_return=True)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 3)
        self.assertEqual(OrderEvent.objects.filter(order=order, kind="restock_return").count(), 1)


class OrderConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.product, self.variant, self.buyer = setup_catalog(stock=1)

    def race(self, operation):
        barrier = Barrier(2)

        def run(number):
            close_old_connections()
            try:
                barrier.wait(timeout=5)
                return operation(number)
            except OrderError as error:
                return error.code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            return list(executor.map(run, range(2)))

    def test_two_buyers_do_not_oversell(self):
        other = User.objects.create_user("other")
        users = [self.buyer, other]
        results = self.race(lambda n: place_order(users[n], uuid4(), payload(self.variant, 1))[1])
        self.assertCountEqual(results, [True, "insufficient_stock"])
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 0)

    def test_concurrent_retries_and_cancellation_are_idempotent(self):
        key = uuid4()
        results = self.race(lambda n: place_order(self.buyer, key, payload(self.variant, 1))[1])
        self.assertCountEqual(results, [True, False])
        order = Order.objects.get()
        seller = User.objects.create_superuser("seller", "", "fixture")
        self.race(lambda n: manage_order(order.pk, seller, "cancelled"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_qty, 1)
        self.assertEqual(OrderEvent.objects.filter(kind="cancelled").count(), 1)


@override_settings(TELEGRAM_BOT_TOKEN="fixture")
class NotificationTests(TestCase):
    def setUp(self):
        _, self.variant, self.buyer = setup_catalog()
        self.profile = self.buyer.telegram_profile

    def subscribe(self):
        self.profile.can_message = self.profile.notify_confirmation = True
        self.profile.save()

    @patch("store.services.notification_delivery._send")
    def test_consent_recipient_idempotency_and_retry_of_definite_rate_limit(self, send):
        self.subscribe()
        send.side_effect = [{"ok": False, "error_code": 429, "parameters": {"retry_after": 1}}, {"ok": True}]
        key = uuid4()
        place_order(self.buyer, key, payload(self.variant))
        place_order(self.buyer, key, payload(self.variant))
        queued = OrderNotification.objects.get()
        self.assertEqual(queued.recipient, self.profile)
        self.assertTrue(dispatch_one())
        self.assertFalse(dispatch_one())
        OrderNotification.objects.update(available_at=timezone.now())
        self.assertTrue(dispatch_one())
        self.assertFalse(dispatch_one())
        self.assertEqual(send.call_args.args[0], self.profile.telegram_id)
        self.assertNotIn("+998", send.call_args.args[1])
        queued.refresh_from_db()
        self.assertEqual(queued.state, "sent")

    @patch("store.services.notification_delivery._send", return_value={"ok": True})
    def test_delivery_command_limits_batch_and_does_not_resend(self, send):
        self.subscribe()
        place_order(self.buyer, uuid4(), payload(self.variant, 1))
        place_order(self.buyer, uuid4(), payload(self.variant, 1))

        output = StringIO()
        for _ in range(3):
            call_command("send_order_notifications", limit=1, stdout=output)
        self.assertEqual(output.getvalue().splitlines(), [
            "Processed 1 notifications.",
            "Processed 1 notifications.",
            "Processed 0 notifications.",
        ])
        self.assertEqual(send.call_count, 2)
        self.assertEqual(OrderNotification.objects.filter(state="sent").count(), 2)

    @patch("store.services.notification_delivery._send", side_effect=TimeoutError)
    def test_ambiguous_failure_is_not_resent(self, send):
        self.subscribe()
        order, _ = place_order(self.buyer, uuid4(), payload(self.variant))
        self.assertTrue(dispatch_one())
        self.assertFalse(dispatch_one())
        send.assert_called_once()
        self.assertEqual(OrderNotification.objects.get().state, "uncertain")
        self.assertTrue(Order.objects.filter(pk=order.pk).exists())

    @patch("store.services.notification_delivery._send")
    def test_disabled_or_revoked_preferences_and_public_status(self, send):
        place_order(self.buyer, uuid4(), payload(self.variant, 1))
        self.assertFalse(OrderNotification.objects.exists())
        self.subscribe()
        place_order(self.buyer, uuid4(), payload(self.variant, 1))
        client = APIClient()
        self.assertEqual(client.get("/api/auth/preferences/").status_code, 403)
        client.force_login(self.buyer)
        self.assertEqual(client.post("/api/auth/preferences/", {
            "notify_confirmation": False, "notify_delivery": False, "notify_marketing": True,
            "notify_status": False, "notification_language": "uz", "can_message": False,
        }, format="json").status_code, 200)
        self.assertTrue(dispatch_one())
        send.assert_not_called()
        self.assertEqual(OrderNotification.objects.get().state, "discarded")
        self.assertEqual(len(client.get("/api/orders/").json()), 2)


    @patch("store.services.notification_delivery._send", return_value={"ok": True})
    def test_demo_does_not_send_to_a_recipient_removed_from_allowlist(self, send):
        self.subscribe()
        place_order(self.buyer, uuid4(), payload(self.variant, 1))
        with self.settings(MODZONE_DEMO_NOTIFY=True, MODZONE_DEMO_TELEGRAM_IDS=frozenset({1})):
            self.assertTrue(dispatch_one())
        send.assert_not_called()
        self.assertEqual(OrderNotification.objects.get().state, "discarded")
