from decimal import Decimal

from django.db import transaction

from store.models import Order, ProductVariant
from store.services.checkout import OrderError
from store.services.order_events import record_event

S = Order.Status
TRANSITIONS = {
    S.CREATED: {S.AWAITING, S.CONFIRMED, S.CANCELLED},
    S.AWAITING: {S.CONFIRMED, S.CANCELLED},
    S.CONFIRMED: {S.PREPARING, S.CANCELLED},
    S.PREPARING: {S.DISPATCHED, S.DELIVERED, S.CANCELLED},
    S.DISPATCHED: {S.DELIVERED, S.REFUSED, S.FAILED},
}
TERMINAL = {S.DELIVERED, S.CANCELLED, S.FAILED, S.REFUSED}


def requires_refund_before_cancellation(order):
    return order.payment_status == Order.PaymentStatus.VERIFIED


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
def manage_order(pk, actor, operation, *, amount=None, note=""):
    if not actor.has_perm("store.change_order"):
        raise OrderError("forbidden")
    order = Order.objects.select_for_update().get(pk=pk)
    if not order.idempotency_key:
        raise OrderError("historical_order")
    previous = order.status
    preference = None
    if operation == "verify_payment":
        if order.payment_status == Order.PaymentStatus.VERIFIED:
            return order
        if order.total_price is None or order.status in TERMINAL - {S.DELIVERED}:
            raise OrderError("payment_not_verifiable")
        if order.payment_method == Order.Payment.CASH and order.status != S.DELIVERED:
            raise OrderError("payment_not_verifiable")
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
        if order.status not in {S.REFUSED, S.FAILED}:
            raise OrderError("return_not_allowed")
        if not _restore(order):
            return order
    else:
        if operation == S.CANCELLED and requires_refund_before_cancellation(order):
            raise OrderError("paid_order_cancellation_forbidden")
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
    record_event(order, operation, actor, previous=previous, amount=amount, note=note, preference=preference)
    return order
