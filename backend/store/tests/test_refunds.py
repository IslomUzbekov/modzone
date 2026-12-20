from decimal import Decimal
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import AnonymousUser, Group, Permission, User
from django.db import connections
from django.test import TestCase, TransactionTestCase

from store.models import Order, OrderEvent, OrderNotification, Refund, StoreSettings
from store.services.checkout import OrderError, place_order
from store.services.order_lifecycle import manage_order
from store.services.refunds import manage_refund
from store.tests.test_checkout_orders import payload, setup_catalog


def refund_fixture():
    _, variant, buyer = setup_catalog()
    StoreSettings.objects.update(
        transfer_enabled=True, transfer_instructions="Fixture instructions",
        delivery_mode="free", coverage="Fixture zone",
    )
    seller = User.objects.create_user("operator", is_staff=True)
    seller.user_permissions.add(*Permission.objects.filter(
        content_type__app_label="store", codename__in=(
            "change_order", "confirm_payment", "request_refund", "confirm_refund", "reconcile_refund",
        ),
    ))
    return variant, buyer, seller


class IncomingPaymentPermissionTests(TestCase):
    def setUp(self):
        self.variant, self.buyer, self.finance = refund_fixture()
        manager = User.objects.create_user("manager", is_staff=True)
        manager.user_permissions.add(Permission.objects.get(content_type__app_label="store", codename="change_order"))
        self.manager = manager

    def place(self, payment_method="transfer"):
        return place_order(self.buyer, uuid4(), payload(self.variant, 1, payment_method=payment_method))[0]

    def test_admin_rejects_order_manager_and_preserves_financial_state(self):
        profile = self.buyer.telegram_profile
        profile.can_message = profile.notify_status = True
        profile.save()
        order = self.place()
        events = list(order.events.values_list("pk", flat=True))
        queue = list(OrderNotification.objects.filter(event__order=order).values_list("pk", flat=True))
        self.client.force_login(self.manager)
        base_url = f"/admin/store/order/{order.pk}/"
        self.assertNotContains(self.client.get(base_url + "operations/"), 'value="verify_payment"')
        self.assertEqual(self.client.post(base_url + "operations/", {"operation": "verify_payment"}).status_code, 403)
        self.assertEqual(self.client.post(base_url + "change/", {"payment_status": "verified"}).status_code, 405)
        with self.assertRaisesMessage(OrderError, "refund_not_eligible"):
            manage_refund(order.pk, self.finance, "request", uuid4(), reason="Fixture review")

        order.refresh_from_db()
        self.variant.refresh_from_db()
        self.assertEqual((order.status, order.payment_status, self.variant.stock_qty), ("created", "unpaid", 2))
        self.assertCountEqual(order.events.values_list("pk", flat=True), events)
        self.assertCountEqual(OrderNotification.objects.filter(event__order=order).values_list("pk", flat=True), queue)
        self.assertFalse(order.refunds.exists())

    def test_request_refund_grant_does_not_authorize_incoming_payment_or_idempotent_retry(self):
        requester = User.objects.create_user("requester", is_staff=True)
        requester.user_permissions.add(*Permission.objects.filter(content_type__app_label="store", codename__in=(
            "change_order", "request_refund",
        )))
        order = self.place()
        for actor in (self.manager, requester, AnonymousUser(), None):
            with self.subTest(actor=actor), self.assertRaisesMessage(OrderError, "forbidden"):
                manage_order(order.pk, actor, "verify_payment")
        manage_order(order.pk, self.finance, "verify_payment", payment_reference="fixture-bank")
        for actor in (self.manager, requester):
            with self.subTest(actor=actor), self.assertRaisesMessage(OrderError, "forbidden"):
                manage_order(order.pk, actor, "verify_payment")
        self.assertEqual(order.events.filter(kind="verify_payment").count(), 1)
        manage_refund(order.pk, requester, "request", uuid4(), reason="Fixture review")
        with self.assertRaisesMessage(OrderError, "forbidden"):
            manage_refund(order.pk, requester, "confirm", uuid4(), reference="fixture-ref")

    def test_group_grant_allows_admin_to_confirm_transfer_and_keeps_audit(self):
        group = Group.objects.create(name="Fixture finance")
        group.permissions.add(Permission.objects.get(content_type__app_label="store", codename="confirm_payment"))
        self.manager.groups.add(group)
        order = self.place()
        self.client.force_login(self.manager)
        url = f"/admin/store/order/{order.pk}/operations/"
        self.assertContains(self.client.get(url), 'value="verify_payment"')
        self.assertEqual(self.client.post(url, {"operation": "verify_payment", "payment_reference": "fixture-bank"}).status_code, 302)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, "verified")
        self.assertEqual(order.events.get(kind="verify_payment").actor_id, self.manager.pk)

    def test_authorized_cash_confirmation_requires_completed_order(self):
        order = self.place("cash")
        with self.assertRaisesMessage(OrderError, "payment_not_verifiable"):
            manage_order(order.pk, self.finance, "verify_payment")
        for action in ("confirmed", "preparing", "delivered"):
            manage_order(order.pk, self.finance, action)
        with self.assertRaisesMessage(OrderError, "forbidden"):
            manage_order(order.pk, self.manager, "verify_payment")
        superuser = User.objects.create_superuser("admin-fixture", "", "fixture")
        self.assertEqual(manage_order(order.pk, superuser, "verify_payment").payment_status, "verified")
        self.assertEqual(order.events.get(kind="verify_payment").actor_id, superuser.pk)


class RefundTests(TestCase):
    def setUp(self):
        self.variant, self.buyer, self.seller = refund_fixture()
        self.order = self.make_order()

    def make_order(self, *, verify=True, **kwargs):
        data = payload(self.variant, 1, payment_method="transfer", **kwargs)
        order, _ = place_order(self.buyer, uuid4(), data)
        if verify:
            manage_order(order.pk, self.seller, "verify_payment", payment_reference=f"fixture-{order.pk}")
        return order

    def refund(self, operation="request", *, actor=None, key=None, **kwargs):
        return manage_refund(self.order.pk, actor or self.seller, operation, key or uuid4(), **kwargs)

    def request_refund(self, **kwargs):
        return self.refund(reason="Fixture reason", **kwargs)

    def confirm_refund(self, **kwargs):
        return self.refund("confirm", **{
            "reference": "fixture-receipt", "amount": Decimal("12.35"), "currency": "UZS", **kwargs,
        })

    def assert_state(self, status, payment, stock):
        self.order.refresh_from_db()
        self.variant.refresh_from_db()
        self.assertEqual((self.order.status, self.order.payment_status, self.variant.stock_qty), (status, payment, stock))

    def test_full_refund_separates_financial_confirmation_and_restock(self):
        profile = self.buyer.telegram_profile
        profile.can_message = profile.notify_status = True
        profile.save()
        requested = self.request_refund()
        self.assert_state("created", "refund_pending", 2)
        self.assertEqual((requested.refund.amount, requested.refund.currency, requested.refund.method), (Decimal("12.35"), "UZS", "transfer"))
        for action in ("cancelled", "confirmed", "verify_payment"):
            with self.subTest(action=action), self.assertRaises(OrderError):
                manage_order(self.order.pk, self.seller, action)

        confirmed = self.confirm_refund()
        self.assert_state("cancelled", "refunded", 2)
        self.assertEqual(confirmed.refund.payment_event.kind, "verify_payment")
        self.assertEqual(confirmed.refund.confirmed_by, self.seller)
        self.assertEqual(confirmed.refund.requested_by, self.seller)
        self.assertEqual(confirmed.refund.external_reference, "fixture-receipt")
        self.client.force_login(self.buyer)
        response = self.client.get(f"/api/orders/{self.order.pk}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["payment_status"], "refunded")
        self.assertNotIn("fixture-receipt", str(response.json()))
        self.assertNotIn("refunds", response.json())
        self.assertEqual(OrderNotification.objects.filter(event__refund=confirmed.refund).count(), 2)
        with self.assertRaisesMessage(OrderError, "sellable_return_required"):
            manage_order(self.order.pk, self.seller, "restock_return")
        for _ in range(2):
            manage_order(self.order.pk, self.seller, "restock_return", sellable_return=True)
        self.assert_state("cancelled", "refunded", 3)
        self.assertEqual(OrderEvent.objects.filter(order=self.order, kind="restock_return").count(), 1)

    def test_idempotency_conflicts_and_wrong_amount_currency(self):
        key = uuid4()
        with self.assertRaisesMessage(OrderError, "invalid_refund_input"):
            self.request_refund(amount=Decimal("0.01"), currency="USD")
        requested = self.request_refund(key=key)
        self.assertEqual(self.request_refund(key=key).pk, requested.pk)
        with self.assertRaisesMessage(OrderError, "refund_idempotency_conflict"):
            self.refund(key=key, reason="Different reason")
        for fields in ({"amount": Decimal("0.01")}, {"currency": "USD"}, {"reference": "   "}):
            with self.subTest(fields=fields), self.assertRaises(OrderError):
                self.confirm_refund(**fields)
        self.assert_state("created", "refund_pending", 2)
        confirmation_key = uuid4()
        confirmed = self.confirm_refund(key=confirmation_key)
        self.assertEqual(self.confirm_refund(key=confirmation_key).pk, confirmed.pk)
        self.assertEqual(self.request_refund(key=key).pk, requested.pk)
        for operation in (self.request_refund, self.confirm_refund):
            with self.assertRaises(OrderError):
                operation()
        self.assertEqual(Refund.objects.count(), 1)

    def test_key_reuse_for_another_order_conflicts(self):
        key = uuid4()
        self.request_refund(key=key)
        self.order = self.make_order()
        with self.assertRaisesMessage(OrderError, "refund_idempotency_conflict"):
            self.request_refund(key=key)
        self.assert_state("created", "verified", 1)
        self.assertEqual(Refund.objects.count(), 1)

    def test_reconciled_confirmation_requires_both_permissions(self):
        self.request_refund()
        self.refund("mark_uncertain", reason="Fixture uncertain result")
        confirmer = User.objects.create_user("confirmer", is_staff=True)
        confirmer.user_permissions.add(Permission.objects.get(codename="confirm_refund"))
        with self.assertRaisesMessage(OrderError, "forbidden"):
            self.confirm_refund(actor=confirmer)
        confirmer.user_permissions.add(Permission.objects.get(codename="reconcile_refund"))
        key = uuid4()
        self.confirm_refund(actor=confirmer, key=key)
        confirmer.user_permissions.remove(Permission.objects.get(codename="reconcile_refund"))
        with self.assertRaisesMessage(OrderError, "forbidden"):
            self.confirm_refund(actor=confirmer, key=key)
        self.assert_state("cancelled", "refunded", 2)

    def test_permissions_and_forged_admin_posts(self):
        regular = User.objects.create_user("regular", is_staff=True)
        regular.user_permissions.add(Permission.objects.get(codename="change_order"))
        url = f"/admin/store/order/{self.order.pk}/refund/"
        self.client.force_login(regular)
        self.assertEqual(self.client.post(url, {"operation": "request", "key": uuid4(), "reason": "Fixture"}).status_code, 403)
        with self.assertRaisesMessage(OrderError, "forbidden"):
            self.request_refund(actor=regular)
        grant = Permission.objects.get(codename="request_refund")
        regular.user_permissions.add(grant)
        self.client.force_login(regular)
        self.assertEqual(self.client.post(url, {"operation": "request", "key": uuid4(), "reason": "Fixture"}).status_code, 302)
        with self.assertRaisesMessage(OrderError, "forbidden"):
            self.confirm_refund(actor=regular)
        self.assertEqual(self.client.post(url, {
            "operation": "confirm", "key": uuid4(), "reference": "Fixture", "amount": "12.35", "currency": "UZS",
        }).status_code, 403)
        self.assert_state("created", "refund_pending", 2)

    def test_uncertain_refund_requires_reconciliation_and_can_be_withdrawn(self):
        requested = self.request_refund()
        self.refund("mark_uncertain", reason="Fixture uncertain result")
        with self.assertRaises(OrderError):
            self.request_refund()
        with self.assertRaises(OrderError):
            self.refund("withdraw", reason="Fixture", no_money_moved=True)
        self.refund("withdraw", reason="Fixture", no_money_moved=True, reference="fixture-reconciliation")
        requested.refund.refresh_from_db()
        self.assertEqual(requested.refund.state, "withdrawn")
        self.assert_state("created", "verified", 2)
        self.assertEqual(self.request_refund().refund.state, "pending")

    def test_withdraw_requires_explicit_no_movement(self):
        self.request_refund()
        with self.assertRaises(OrderError):
            self.refund("withdraw", reason="Fixture")
        self.refund("withdraw", reason="Fixture", no_money_moved=True)
        self.assert_state("created", "verified", 2)

    def test_existing_cancelled_verified_order_can_be_resolved_if_payment_is_documented(self):
        Order.objects.filter(pk=self.order.pk).update(status="cancelled", stock_restored=True)
        self.request_refund()
        self.confirm_refund()
        self.assert_state("cancelled", "refunded", 2)

    def test_unpaid_and_missing_legacy_evidence_are_rejected(self):
        Order.objects.filter(pk=self.order.pk).update(payment_status="unpaid")
        with self.assertRaisesMessage(OrderError, "refund_not_eligible"):
            self.request_refund()
        Order.objects.filter(pk=self.order.pk).update(payment_status="verified")
        self.order.events.filter(kind="verify_payment").delete()
        with self.assertRaisesMessage(OrderError, "payment_reconciliation_required"):
            self.request_refund()

    def test_paid_failed_or_refused_keeps_fulfillment_state_and_stock(self):
        for status in ("failed", "refused"):
            with self.subTest(status=status):
                self.order = self.make_order(fulfillment="delivery", address="Fixture", delivery_zone="Fixture zone")
                for action in ("confirmed", "preparing", "dispatched"):
                    manage_order(self.order.pk, self.seller, action)
                with self.assertRaises(OrderError):
                    self.request_refund()
                manage_order(self.order.pk, self.seller, status, note="Fixture reason")
                self.request_refund()
                self.confirm_refund(reference=f"fixture-{status}")
                self.assert_state(status, "refunded", 1 if status == "failed" else 0)

    def test_confirmation_rolls_back_on_outbox_failure(self):
        self.request_refund()
        with patch("store.services.refunds.record_event", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.confirm_refund()
        self.assert_state("created", "refund_pending", 2)
        self.assertEqual(Refund.objects.get().state, "pending")
        self.assertFalse(self.order.events.filter(kind="refund_confirmed").exists())


class RefundRaceTests(TransactionTestCase):
    def test_concurrent_requests_and_confirmations(self):
        variant, buyer, seller = refund_fixture()
        order, _ = place_order(buyer, uuid4(), payload(variant, 1, payment_method="transfer"))
        manage_order(order.pk, seller, "verify_payment", payment_reference="fixture-bank")

        def race(operation, **kwargs):
            gate = Barrier(2)

            def run(_):
                try:
                    gate.wait(timeout=5)
                    return manage_refund(order.pk, seller, operation, uuid4(), **kwargs).kind
                except OrderError as error:
                    return error.code
                finally:
                    connections.close_all()

            with ThreadPoolExecutor(max_workers=2) as executor:
                return list(executor.map(run, range(2)))

        self.assertCountEqual(race("request", reason="Fixture"), ["refund_requested", "refund_not_eligible"])
        self.assertCountEqual(
            race("confirm", amount=Decimal("12.35"), currency="UZS", reference="fixture-receipt"),
            ["refund_confirmed", "refund_not_pending"],
        )
        self.assertEqual(Refund.objects.filter(order=order, state="confirmed").count(), 1)
        self.assertEqual(order.events.filter(kind="refund_confirmed").count(), 1)
        variant.refresh_from_db()
        self.assertEqual(variant.stock_qty, 2)
