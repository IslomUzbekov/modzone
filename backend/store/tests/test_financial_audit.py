from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import Permission, User
from django.db import connections
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from store.models import FinancialCase, Order, OrderEvent
from store.services.checkout import OrderError, place_order
from store.services.financial_cases import manage_case
from store.services.financial_reporting import financial_report
from store.services.order_lifecycle import manage_order
from store.services.refunds import manage_refund
from store.tests.test_checkout_orders import payload
from store.tests.test_refunds import refund_fixture


def grant(actor, codename):
    actor.user_permissions.add(Permission.objects.get(content_type__app_label="store", codename=codename))


class FinancialAuditTests(TestCase):
    def setUp(self):
        self.variant, self.buyer, self.finance = refund_fixture()
        grant(self.finance, "view_financial_report")
        self.order, _ = place_order(self.buyer, uuid4(), payload(self.variant, 1, payment_method="transfer"))

    def report(self, start=None, end=None):
        now = timezone.now()
        return financial_report(self.finance, start or now - timedelta(days=1), end or now + timedelta(days=1))

    def case(self, operation, key=None, **fields):
        return manage_case(self.order.pk, self.finance, operation, key or uuid4(), **fields)

    def test_payment_and_refund_audit_and_reporting(self):
        manage_order(self.order.pk, self.finance, "verify_payment", payment_reference="incoming-1")
        event = self.order.events.get(kind="verify_payment")
        self.assertEqual((event.financial_amount, event.financial_currency, event.financial_method),
                         (Decimal("12.35"), "UZS", "transfer"))
        self.assertEqual((event.previous_payment_status, event.payment_status), ("unpaid", "verified"))
        Order.objects.filter(pk=self.order.pk).update(created_at=timezone.now() - timedelta(days=40))

        requested = manage_refund(self.order.pk, self.finance, "request", uuid4(), reason="Fixture")
        self.assertEqual((requested.previous_payment_status, requested.payment_status), ("verified", "refund_pending"))
        row = self.report()["transfers"]["transfer"]
        self.assertEqual((row["incoming"], row["outgoing"], row["pending"]), (Decimal("12.35"), 0, Decimal("12.35")))

        confirmed = manage_refund(self.order.pk, self.finance, "confirm", uuid4(),
                                  amount=Decimal("12.35"), currency="UZS", reference="outgoing-1")
        self.assertEqual((confirmed.previous_status, confirmed.status), ("created", "cancelled"))
        self.assertEqual((confirmed.previous_payment_status, confirmed.payment_status), ("refund_pending", "refunded"))
        self.assertEqual(confirmed.financial_reference, "outgoing-1")
        row = self.report()["transfers"]["transfer"]
        self.assertEqual((row["incoming"], row["outgoing"], row["pending"], row["net"]),
                         (Decimal("12.35"), Decimal("12.35"), 0, 0))
        self.assertEqual(self.report(event.created_at, confirmed.refund.confirmed_at)["transfers"]["transfer"]["incoming"],
                         Decimal("12.35"))
        self.assertEqual(self.report(event.created_at, confirmed.refund.confirmed_at)["transfers"]["transfer"]["outgoing"], 0)
        later = event.created_at + timedelta(days=1)
        self.assertEqual(self.report(later, later + timedelta(days=1))["transfers"]["transfer"]["incoming"], 0)

    def test_late_transfer_has_separate_event_and_idempotent_resolution(self):
        manage_order(self.order.pk, self.finance, "cancelled")
        key = uuid4()
        opened = self.case("open", key=key, category="late_transfer", reason="Fixture")
        self.assertEqual(self.case("open", key=key, category="late_transfer", reason="Fixture").pk, opened.pk)
        with self.assertRaisesMessage(OrderError, "financial_key_conflict"):
            self.case("open", key=key, category="missing_evidence", reason="Fixture")
        self.assertIsNone(opened.financial_case.amount)
        case_id = opened.financial_case_id
        evidence = dict(case_id=case_id, amount=Decimal("12.35"), currency="UZS", reference="late-1", reason="Fixture")
        movement = self.case("record_late_transfer", **evidence)
        with self.assertRaises(OrderError):
            self.case("record_late_transfer", **evidence)
        self.assertEqual(movement.financial_reference, "late-1")
        resolution_key = uuid4()
        resolution = self.case("resolve", key=resolution_key, case_id=case_id, reason="Fixture escalation complete")
        self.assertEqual(self.case("resolve", key=resolution_key, case_id=case_id,
                                   reason="Fixture escalation complete").pk, resolution.pk)
        self.order.refresh_from_db()
        self.variant.refresh_from_db()
        self.assertEqual((self.order.status, self.order.payment_status, self.variant.stock_qty), ("cancelled", "unpaid", 3))
        self.assertEqual(self.report()["transfers"]["transfer"]["incoming"], Decimal("12.35"))
        self.assertFalse(self.report()["open_cases"])

    def test_legacy_and_uncertain_amounts_remain_visible(self):
        # A previous version could leave a verified record without an incoming amount.
        Order.objects.filter(pk=self.order.pk).update(status="cancelled", payment_status="verified")
        OrderEvent.objects.create(order=self.order, actor=self.finance, kind="verify_payment", status="cancelled")
        self.case("open", category="missing_evidence", reason="Fixture")
        report = self.report()
        self.assertIn(self.order.pk, report["unknown_incoming_orders"])
        self.assertEqual(report["transfers"]["transfer"]["incoming"], 0)
        self.assertIsNone(report["open_cases"][0].amount)
        manage_refund(self.order.pk, self.finance, "request", uuid4(), reason="Fixture")
        manage_refund(self.order.pk, self.finance, "mark_uncertain", uuid4(), reason="Fixture")
        report = self.report()
        self.assertEqual(report["uncertain_refunds"], 1)
        self.assertEqual(report["transfers"]["transfer"]["pending"], Decimal("12.35"))
        self.assertEqual(report["transfers"]["transfer"]["outgoing"], 0)
        opened = self.case("open", category="uncertain_refund", reason="Fixture case")
        self.case("resolve", case_id=opened.financial_case_id, reason="Fixture review")
        self.order.refresh_from_db()
        self.assertEqual(self.order.payment_status, "refund_pending")
        with self.assertRaisesMessage(OrderError, "refund_not_eligible"):
            manage_refund(self.order.pk, self.finance, "request", uuid4(), reason="Fixture repeat")

    def test_recording_late_transfer_requires_both_financial_permissions(self):
        manage_order(self.order.pk, self.finance, "cancelled")
        opened = self.case("open", category="late_transfer", reason="Fixture")
        reconciler = User.objects.create_user("reconciler", is_staff=True)
        grant(reconciler, "reconcile_refund")
        with self.assertRaisesMessage(OrderError, "forbidden"):
            manage_case(self.order.pk, reconciler, "record_late_transfer", uuid4(), case_id=opened.financial_case_id,
                        amount=Decimal("12.35"), currency="UZS", reference="fixture-unauthorized", reason="Fixture")
        self.assertFalse(self.order.events.filter(kind="late_transfer_recorded").exists())

    def test_reference_is_unique_across_incoming_movements_and_rejections_roll_back(self):
        manage_order(self.order.pk, self.finance, "verify_payment", payment_reference="duplicate-1")
        other, _ = place_order(self.buyer, uuid4(), payload(self.variant, 1, payment_method="transfer"))
        manage_order(other.pk, self.finance, "cancelled")
        opened = manage_case(other.pk, self.finance, "open", uuid4(), category="late_transfer", reason="Fixture")
        with self.assertRaisesMessage(OrderError, "financial_reference_conflict"):
            manage_case(other.pk, self.finance, "record_late_transfer", uuid4(), case_id=opened.financial_case_id,
                        amount=Decimal("12.35"), currency="UZS", reference="duplicate-1", reason="Fixture")
        self.assertFalse(other.events.filter(kind="late_transfer_recorded").exists())
        with patch("store.services.financial_cases.record_event", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.case("open", category="duplicate_reference", reason="Fixture")
        self.assertEqual(FinancialCase.objects.count(), 1)

    def test_admin_and_service_permissions(self):
        staff = User.objects.create_user("ordinary-manager", is_staff=True)
        grant(staff, "change_order")
        self.client.force_login(staff)
        self.assertEqual(self.client.get(f"/admin/auth/user/{staff.pk}/change/").status_code, 403)
        url = f"/admin/store/order/{self.order.pk}/reconciliation/"
        data = {"operation": "open", "key": uuid4(), "category": "mismatch", "reason": "Fixture"}
        self.assertEqual(self.client.post(url, data).status_code, 403)
        self.assertEqual(self.client.get("/admin/store/order/financial-report/").status_code, 403)
        with self.assertRaisesMessage(OrderError, "forbidden"):
            financial_report(staff, timezone.now(), timezone.now() + timedelta(days=1))
        self.client.force_login(self.finance)
        self.assertEqual(self.client.post(url, data).status_code, 302)
        case = FinancialCase.objects.get()
        self.assertEqual(self.client.post(f"/admin/store/financialcase/{case.pk}/change/", {
            "resolved": "True", "amount": "50.00",
        }).status_code, 403)
        self.assertEqual(self.client.get("/admin/store/order/financial-report/").status_code, 200)
        self.assertContains(self.client.get(url), case.get_category_display())
        case.refresh_from_db()
        self.assertFalse(case.resolved_at)
        self.assertIsNone(case.amount)


class FinancialCaseRaceTests(TransactionTestCase):
    def test_same_late_transfer_reference_is_recorded_once(self):
        variant, buyer, actor = refund_fixture()
        order, _ = place_order(buyer, uuid4(), payload(variant, 1, payment_method="transfer"))
        manage_order(order.pk, actor, "cancelled")
        opened = manage_case(order.pk, actor, "open", uuid4(), category="late_transfer", reason="Fixture")
        barrier = Barrier(2)

        def record(_):
            try:
                barrier.wait(timeout=5)
                return manage_case(order.pk, actor, "record_late_transfer", uuid4(), case_id=opened.financial_case_id,
                                   amount=Decimal("12.35"), currency="UZS", reference="fixture-race", reason="Fixture").kind
            except OrderError as error:
                return error.code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            self.assertCountEqual(executor.map(record, range(2)), ["late_transfer_recorded", "late_transfer_ineligible"])
        self.assertEqual(order.events.filter(kind="late_transfer_recorded").count(), 1)
