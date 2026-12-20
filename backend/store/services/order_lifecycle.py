from decimal import Decimal

from django.db import IntegrityError, transaction

from store.models import Order, ProductVariant, Refund
from store.services.checkout import OrderError
from store.services.order_events import log_financial_denial, record_event

S = Order.Status
TRANSITIONS = {
    S.CREATED: {S.AWAITING, S.CONFIRMED, S.CANCELLED},
    S.AWAITING: {S.CONFIRMED, S.CANCELLED},
    S.CONFIRMED: {S.PREPARING, S.CANCELLED},
    S.PREPARING: {S.DISPATCHED, S.DELIVERED, S.CANCELLED},
    S.DISPATCHED: {S.DELIVERED, S.REFUSED, S.FAILED},
}
TERMINAL = {S.DELIVERED, S.CANCELLED, S.FAILED, S.REFUSED}
PRE_SHIPMENT = {status for status, targets in TRANSITIONS.items() if S.CANCELLED in targets}


def can_confirm_payment(actor):
    return bool(
        actor is not None and actor.is_authenticated and actor.is_active and actor.is_staff
        and actor.has_perm("store.confirm_payment")
    )


def requires_refund_before_cancellation(order):
    return order.payment_status in {Order.PaymentStatus.VERIFIED, Order.PaymentStatus.REFUND_PENDING}


def _restore(order):
    if order.stock_restored:
        return False
    items = dict(order.items.values_list("variant_id", "quantity"))
    variants = list(ProductVariant.objects.select_for_update().filter(pk__in=items).order_by("pk"))
    if not items or len(variants) != len(items) or None in items:
        raise OrderError("stock_snapshot_missing")
    for variant in variants:
        variant.stock_qty += items[variant.pk]
        if variant.stock_qty > 2**31 - 1:
            raise OrderError("stock_limit")
    ProductVariant.objects.bulk_update(variants, ["stock_qty"])
    order.stock_restored = True
    return True


@transaction.atomic
def manage_order(pk, actor, operation, *, amount=None, note="", sellable_return=False, payment_reference=""):
    can_change = actor is not None and actor.is_authenticated and actor.has_perm("store.change_order")
    if operation == "verify_payment":
        if not can_confirm_payment(actor) or not (can_change or actor.has_perm("store.view_order")):
            log_financial_denial(pk, actor, "verify_payment")
            raise OrderError("forbidden")
    elif not can_change:
        raise OrderError("forbidden")
    order = Order.objects.select_for_update().get(pk=pk)
    if not order.idempotency_key:
        raise OrderError("historical_order")
    previous = order.status
    preference = None
    financial = {}
    if operation == "verify_payment":
        payment_reference = payment_reference.strip()
        if order.payment_status == Order.PaymentStatus.VERIFIED:
            if payment_reference and not order.events.filter(
                kind="verify_payment", financial_reference=payment_reference,
            ).exists():
                raise OrderError("financial_reference_conflict")
            return order
        if (order.payment_status != Order.PaymentStatus.UNPAID or order.total_price is None
                or order.status in TERMINAL - {S.DELIVERED}):
            raise OrderError("payment_not_verifiable")
        if order.payment_method == Order.Payment.CASH and order.status != S.DELIVERED:
            raise OrderError("payment_not_verifiable")
        if (order.total_price < 0 or order.payment_method not in Order.Payment.values
                or len(payment_reference) > 160
                or (order.payment_method == Order.Payment.TRANSFER and order.total_price and not payment_reference)):
            raise OrderError("payment_evidence_required")
        financial = {
            "financial_amount": order.total_price, "financial_currency": Refund.CURRENCY,
            "financial_method": order.payment_method, "financial_reference": payment_reference,
            "previous_payment_status": order.payment_status, "payment_status": Order.PaymentStatus.VERIFIED,
        }
        order.payment_status = Order.PaymentStatus.VERIFIED
        preference = "notify_status"
    elif operation == "confirm_fee":
        if order.fulfillment != Order.Fulfillment.DELIVERY or order.total_price is not None or order.status in TERMINAL:
            raise OrderError("fee_not_pending")
        if amount is None or amount < Decimal(0):
            raise OrderError("amount_required")
        order.delivery_fee = amount
        order.total_price = order.subtotal + amount
        preference = "notify_delivery"
    elif operation == "mark_attempted":
        if order.status != S.DISPATCHED or order.fulfillment != Order.Fulfillment.DELIVERY:
            raise OrderError("attempt_not_allowed")
        if order.delivery_attempted:
            return order
        order.delivery_attempted = True
        preference = "notify_delivery"
    elif operation == "record_expense":
        if order.fulfillment != Order.Fulfillment.DELIVERY or not order.delivery_attempted or amount is None or amount < 0:
            raise OrderError("expense_not_allowed")
        if order.delivery_expense == amount and order.delivery_note == note:
            return order
        order.delivery_expense, order.delivery_note = amount, note
    elif operation == "restock_return":
        if (order.status not in {S.REFUSED, S.FAILED}
                and not (order.status == S.CANCELLED and order.payment_status == Order.PaymentStatus.REFUNDED)):
            raise OrderError("return_not_allowed")
        if not order.stock_restored and sellable_return is not True:
            raise OrderError("sellable_return_required")
        if not _restore(order):
            return order
    else:
        if operation == S.CANCELLED and requires_refund_before_cancellation(order):
            raise OrderError("paid_order_cancellation_forbidden")
        if order.payment_status == Order.PaymentStatus.REFUND_PENDING and operation in TRANSITIONS.get(previous, ()):
            raise OrderError("refund_blocks_fulfillment")
        if operation == previous and operation in {S.CANCELLED, S.REFUSED, S.FAILED}:
            return order
        if operation not in TRANSITIONS.get(previous, set()):
            raise OrderError("invalid_transition")
        if operation in {S.CONFIRMED, S.DISPATCHED, S.DELIVERED} and order.total_price is None:
            raise OrderError("delivery_fee_pending")
        if (operation == S.DISPATCHED and order.fulfillment != Order.Fulfillment.DELIVERY
                or operation == S.DELIVERED and previous == S.PREPARING and order.fulfillment != Order.Fulfillment.PICKUP):
            raise OrderError("wrong_fulfillment")
        if operation in {S.REFUSED, S.FAILED} and not note:
            raise OrderError("delivery_reason_required")
        if operation == S.CANCELLED:
            _restore(order)
        if order.fulfillment == Order.Fulfillment.DELIVERY and operation in {S.DELIVERED, S.REFUSED, S.FAILED}:
            order.delivery_attempted = True
        if operation in {S.REFUSED, S.FAILED}:
            order.delivery_note = note
        order.status = operation
        preference = "notify_delivery" if order.fulfillment == Order.Fulfillment.DELIVERY and operation in {
            S.DISPATCHED, S.DELIVERED, S.REFUSED, S.FAILED,
        } else "notify_status"

    order.save()
    try:
        record_event(order, operation, actor, previous=previous, amount=amount, note=note, preference=preference, **financial)
    except IntegrityError as error:
        if getattr(getattr(error.__cause__, "diag", None), "constraint_name", None) != "unique_incoming_payment_reference":
            raise
        raise OrderError("financial_reference_conflict") from error
    return order
