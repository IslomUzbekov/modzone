import hashlib
import json
import re
from decimal import Decimal
from uuid import UUID

from django.db import IntegrityError, transaction
from django.utils import timezone

from store.models import FinancialCase, Order, OrderEvent, Refund
from store.services.checkout import OrderError
from store.services.order_events import log_financial_denial, record_event
from store.services.order_lifecycle import can_confirm_payment
from store.services.refunds import has_refund_permission


@transaction.atomic
def manage_case(pk, actor, operation, key, *, case_id=None, category="", amount=None, currency="", reference="", reason=""):
    if not has_refund_permission(actor, "reconcile_refund") or (
        operation == "record_late_transfer" and not can_confirm_payment(actor)
    ):
        log_financial_denial(pk, actor, "reconciliation")
        raise OrderError("forbidden")
    if operation not in {"open", "record_late_transfer", "resolve"}:
        raise OrderError("invalid_financial_case")
    try:
        key = UUID(str(key))
    except (ValueError, TypeError):
        raise OrderError("invalid_financial_key") from None
    reason, reference, currency = reason.strip(), reference.strip(), currency.strip().upper()
    if (not reason or len(reason) > 500 or len(reference) > 160 or (currency and not re.fullmatch("[A-Z]{3}", currency))
            or (amount is not None and (not isinstance(amount, Decimal) or not amount.is_finite()
                or not 0 <= amount < 10**20 or amount != amount.quantize(Decimal("0.01"))))):
        raise OrderError("invalid_financial_case")
    if (operation == "open" and (case_id is not None or category not in FinancialCase.Category.values)
            or operation != "open" and (case_id is None or category)
            or operation == "resolve" and (amount is not None or currency)):
        raise OrderError("invalid_financial_case")

    digest = hashlib.sha256(json.dumps([
        operation, case_id, category, None if amount is None else format(amount, ".2f"), currency, reference, reason,
    ]).encode()).hexdigest()
    order = Order.objects.select_for_update().get(pk=pk)
    prior = OrderEvent.objects.filter(operation_key=key).first()
    if prior:
        if prior.order_id != pk or prior.actor_id != actor.pk or prior.operation_digest != digest:
            raise OrderError("financial_key_conflict")
        return prior

    if operation == "open":
        if (category == FinancialCase.Category.UNCERTAIN_REFUND
                and not order.refunds.filter(state=Refund.State.UNCERTAIN).exists()):
            raise OrderError("refund_reconciliation_required")
        case = FinancialCase.objects.create(
            order=order, category=category, amount=amount, currency=currency, evidence_reference=reference, responsible=actor,
        )
        kind = "financial_case_opened"
    else:
        case = FinancialCase.objects.select_for_update().filter(order=order, pk=case_id, resolved_at__isnull=True).first()
        if case is None:
            raise OrderError("financial_case_not_open")
        if operation == "record_late_transfer":
            if (case.category != FinancialCase.Category.LATE_TRANSFER or order.status != Order.Status.CANCELLED
                    or order.payment_status != Order.PaymentStatus.UNPAID or order.payment_method != Order.Payment.TRANSFER
                    or order.events.filter(kind="verify_payment").exists()
                    or case.events.filter(kind="late_transfer_recorded").exists()):
                raise OrderError("late_transfer_ineligible")
            if not amount or currency != Refund.CURRENCY or not reference:
                raise OrderError("late_transfer_evidence_required")
            if ((case.amount is not None and case.amount != amount) or (case.currency and case.currency != currency)):
                raise OrderError("late_transfer_evidence_required")
            case.amount, case.currency = amount, currency
            case.save(update_fields=("amount", "currency"))
            kind = "late_transfer_recorded"
        else:
            case.resolved_at = timezone.now()
            case.save(update_fields=("resolved_at",))
            kind = "financial_case_resolved"

    try:
        return record_event(
            order, kind, actor, previous=order.status, note=reason, financial_case=case, operation_key=key,
            operation_digest=digest, financial_reference=reference, financial_amount=amount, financial_currency=currency,
            financial_method=Order.Payment.TRANSFER if kind == "late_transfer_recorded" else order.payment_method,
            previous_payment_status=order.payment_status, payment_status=order.payment_status,
        )
    except IntegrityError as error:
        constraint = getattr(getattr(error.__cause__, "diag", None), "constraint_name", None)
        if constraint == "unique_financial_operation_key":
            raise OrderError("financial_key_conflict") from error
        if constraint == "unique_incoming_payment_reference":
            raise OrderError("financial_reference_conflict") from error
        raise
