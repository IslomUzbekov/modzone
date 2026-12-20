from decimal import Decimal
from uuid import uuid4

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class RefundMigrationTests(TransactionTestCase):
    def test_preserves_legacy_order_and_payment_history_without_creating_refunds(self):
        old = [("store", "0019_welcome_completion")]
        new = [("store", "0024_store_roles")]
        executor = MigrationExecutor(connection)
        executor.migrate(old)
        self.addCleanup(self.restore_latest)
        apps = executor.loader.project_state(old).apps
        user = apps.get_model("auth", "User").objects.create(username="legacy-buyer")
        operator = apps.get_model("auth", "User").objects.create(username="legacy-operator")
        order_model = apps.get_model("store", "Order")
        older = order_model.objects.create(user=user, status="paid", total_price=Decimal("25"))
        documented = order_model.objects.create(
            user=user, status="cancelled", payment_status="verified", payment_method="transfer",
            total_price=Decimal("31"), subtotal=Decimal("30"), delivery_fee=Decimal("1"),
            idempotency_key=uuid4(), stock_restored=True,
        )
        event = apps.get_model("store", "OrderEvent").objects.create(
            order=documented, actor=operator, kind="verify_payment", status="confirmed",
        )

        executor = MigrationExecutor(connection)
        executor.migrate(new)
        apps = executor.loader.project_state(new).apps
        order_model = apps.get_model("store", "Order")
        self.assertEqual(order_model.objects.filter(pk=older.pk).values_list("status", "payment_status").get(), ("paid", ""))
        saved = order_model.objects.get(pk=documented.pk)
        self.assertEqual((saved.status, saved.payment_status, saved.total_price), ("cancelled", "verified", Decimal("31")))
        self.assertEqual(saved.idempotency_key, documented.idempotency_key)
        self.assertEqual(saved.user_id, user.pk)
        self.assertFalse(apps.get_model("store", "CustomerAnonymization").objects.exists())
        self.assertFalse(apps.get_model("store", "RoleChange").objects.exists())
        self.assertFalse(apps.get_model("auth", "Group").objects.filter(name__startswith="Modzone /").exists())
        self.assertTrue(saved.stock_restored)
        saved_event = apps.get_model("store", "OrderEvent").objects.get(pk=event.pk)
        self.assertEqual(saved_event.actor_id, operator.pk)
        self.assertEqual(saved_event.kind, "verify_payment")
        self.assertIsNone(saved_event.refund_id)
        self.assertIsNone(saved_event.operation_key)
        self.assertIsNone(saved_event.financial_amount)
        self.assertIsNone(saved_event.financial_case_id)
        self.assertEqual(saved_event.financial_reference, "")
        self.assertFalse(apps.get_model("store", "Refund").objects.exists())
        self.assertFalse(apps.get_model("store", "FinancialCase").objects.exists())

    def restore_latest(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
