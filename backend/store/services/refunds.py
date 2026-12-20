import hashlib
import json
from decimal import Decimal
from uuid import UUID

from django.contrib.auth.models import Permission
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from store.models import FinancialCase, Order, OrderEvent, Refund
from store.services.checkout import OrderError
from store.services.order_events import log_financial_denial, record_event
from store.services.order_lifecycle import PRE_SHIPMENT


PERMISSIONS = {
    "request": "request_refund",
    "confirm": "confirm_refund",
    "mark_uncertain": "reconcile_refund",
    "withdraw": "reconcile_refund",
}


def has_refund_permission(actor, codename):
    # Financial permissions must be assigned, including for administrators.
    if actor is None or not (actor.is_authenticated and actor.is_active and actor.is_staff):
        return False
    return Permission.objects.filter(
        Q(user=actor) | Q(group__user=actor), content_type__app_label="store",
        content_type__model="refund", codename=codename,
    ).exists()


def _request(order, actor, key, reason):
    if order.payment_status != Order.PaymentStatus.VERIFIED or order.status not in (
        PRE_SHIPMENT | {Order.Status.CANCELLED, Order.Status.FAILED, Order.Status.REFUSED}
    ):
        raise OrderError("refund_not_eligible")
    if not reason:
        raise OrderError("refund_reason_required")
    if order.financial_cases.filter(category=FinancialCase.Category.UNCERTAIN_REFUND, resolved_at__isnull=True).exists():
        raise OrderError("refund_reconciliation_required")
    payment = order.events.filter(kind="verify_payment", actor__isnull=False).first()
    if (not order.idempotency_key or not payment or order.payment_method not in Order.Payment.values
            or order.total_price is None or order.total_price <= 0
            or order.subtotal is None or order.delivery_fee is None
            or order.total_price != order.subtotal + order.delivery_fee
            or (payment.amount is not None and payment.amount != order.total_price)):
        raise OrderError("payment_reconciliation_required")

    refund = Refund.objects.create(
        order=order, payment_event=payment, amount=order.total_price, method=order.payment_method,
        reason=reason, requested_by=actor, idempotency_key=key,
    )
    order.payment_status = Order.PaymentStatus.REFUND_PENDING
    return refund


def _confirm(order, refund, actor, amount, currency, reference):
    if amount != refund.amount or currency != refund.currency or not reference:
        raise OrderError("refund_evidence_required")
    if order.status not in (PRE_SHIPMENT | {Order.Status.CANCELLED, Order.Status.FAILED, Order.Status.REFUSED}):
        raise OrderError("refund_not_eligible")

    refund.state = Refund.State.CONFIRMED
    refund.confirmed_at = timezone.now()
    refund.confirmed_by = actor
    refund.external_reference = reference
    try:
        with transaction.atomic():
            refund.save(update_fields=("state", "confirmed_at", "confirmed_by", "external_reference"))
    except IntegrityError as error:
        if getattr(getattr(error.__cause__, "diag", None), "constraint_name", None) != "unique_refund_reference":
            raise
        raise OrderError("refund_reference_conflict") from error

    order.payment_status = Order.PaymentStatus.REFUNDED
    if order.status in PRE_SHIPMENT:
        order.status = Order.Status.CANCELLED


@transaction.atomic
def manage_refund(pk, actor, operation, key, *, reason="", reference="", amount=None, currency="", no_money_moved=False):
    permission = PERMISSIONS.get(operation)
    if not permission or not has_refund_permission(actor, permission):
        log_financial_denial(pk, actor, f"refund:{permission or 'invalid'}")
        raise OrderError("forbidden")
    try:
        key = UUID(str(key))
    except (ValueError, TypeError):
        raise OrderError("invalid_refund_key") from None

    reason, reference, currency = reason.strip(), reference.strip(), currency.strip().upper()
    if len(reason) > 320 or len(reference) > 160 or len(currency) > 3:
        raise OrderError("invalid_refund_input")
    if amount is not None and (
        not isinstance(amount, Decimal) or not amount.is_finite() or not 0 < amount < 10**20
        or amount != amount.quantize(Decimal("0.01"))
    ):
        raise OrderError("invalid_refund_input")
    no_money_moved = no_money_moved is True
    if ((operation != "confirm" and (amount is not None or currency))
            or (operation != "withdraw" and no_money_moved)):
        raise OrderError("invalid_refund_input")
    digest = hashlib.sha256(json.dumps([
        operation, reason, reference, None if amount is None else format(amount, ".2f"),
        currency, no_money_moved,
    ]).encode()).hexdigest()

    order = Order.objects.select_for_update().get(pk=pk)
    prior = OrderEvent.objects.filter(operation_key=key).first()
    if prior:
        if prior.order_id != order.pk or prior.operation_digest != digest or prior.actor_id != actor.pk:
            raise OrderError("refund_idempotency_conflict")
        if (operation == "confirm" and prior.refund.events.filter(kind="refund_uncertain").exists()
                and not has_refund_permission(actor, "reconcile_refund")):
            log_financial_denial(pk, actor, "refund:reconcile_confirmation")
            raise OrderError("forbidden")
        return prior

    previous = order.status
    previous_payment = order.payment_status
    preference = None
    if operation == "request":
        refund = _request(order, actor, key, reason)
        kind, preference = "refund_requested", "notify_status"
    else:
        if order.payment_status != Order.PaymentStatus.REFUND_PENDING:
            raise OrderError("refund_not_pending")
        refund = Refund.objects.select_for_update().get(
            order=order, state__in=(Refund.State.PENDING, Refund.State.UNCERTAIN),
        )
        unresolved = refund.state == Refund.State.UNCERTAIN
        if operation == "confirm":
            if unresolved and not has_refund_permission(actor, "reconcile_refund"):
                log_financial_denial(pk, actor, "refund:reconcile_confirmation")
                raise OrderError("forbidden")
            _confirm(order, refund, actor, amount, currency, reference)
            kind, preference = "refund_confirmed", "notify_status"
        elif operation == "mark_uncertain":
            if unresolved or not reason:
                raise OrderError("refund_reconciliation_required")
            refund.state = Refund.State.UNCERTAIN
            refund.save(update_fields=("state",))
            kind = "refund_uncertain"
        else:
            if not no_money_moved or not reason or (unresolved and not reference):
                raise OrderError("refund_reconciliation_required")
            refund.state = Refund.State.WITHDRAWN
            refund.save(update_fields=("state",))
            order.payment_status = Order.PaymentStatus.VERIFIED
            kind, preference = "refund_withdrawn", "notify_status"

    order.save(update_fields=("status", "payment_status", "updated_at"))
    try:
        return record_event(
            order, kind, actor, previous=previous, note=reason, preference=preference,
            refund=refund, operation_key=key, operation_digest=digest,
            financial_amount=refund.amount, financial_currency=refund.currency, financial_method=refund.method,
            financial_reference=reference, previous_payment_status=previous_payment, payment_status=order.payment_status,
        )
    except IntegrityError as error:
        if getattr(getattr(error.__cause__, "diag", None), "constraint_name", None) != "unique_financial_operation_key":
            raise
        raise OrderError("refund_idempotency_conflict") from error
