from decimal import Decimal

from django.db.models import Q, Sum
from django.utils.timezone import is_aware

from store.models import FinancialCase, Order, OrderEvent, Refund
from store.services.checkout import OrderError


REPORT_PERMISSION = "store.view_financial_report"


def can_view_financial_report(actor):
    return bool(actor is not None and actor.is_authenticated and actor.is_active and actor.is_staff
                and actor.has_perm(REPORT_PERMISSION))


def financial_report(actor, start, end):
    """Recorded movements in [start, end) and the current unresolved backlog."""
    if not can_view_financial_report(actor):
        raise OrderError("forbidden")
    if not is_aware(start) or not is_aware(end) or start >= end:
        raise OrderError("invalid_financial_period")

    incoming = OrderEvent.objects.filter(
        kind__in=("verify_payment", "late_transfer_recorded"), created_at__gte=start, created_at__lt=end,
        financial_currency=Refund.CURRENCY, financial_amount__gte=0,
    )
    confirmed = Refund.objects.filter(
        state=Refund.State.CONFIRMED, confirmed_at__gte=start, confirmed_at__lt=end, currency=Refund.CURRENCY,
    )
    pending = Refund.objects.filter(state__in=(Refund.State.PENDING, Refund.State.UNCERTAIN), currency=Refund.CURRENCY)
    incoming_totals = dict(incoming.values("financial_method").annotate(total=Sum("financial_amount"))
                           .values_list("financial_method", "total"))
    outgoing_totals = dict(confirmed.values("method").annotate(total=Sum("amount")).values_list("method", "total"))
    pending_totals = dict(pending.values("method").annotate(total=Sum("amount")).values_list("method", "total"))
    zero = Decimal("0.00")
    transfers = {}
    for method in Order.Payment.values:
        received = incoming_totals.get(method, zero)
        returned = outgoing_totals.get(method, zero)
        transfers[method] = {
            "incoming": received, "outgoing": returned, "net": received - returned,
            "pending": pending_totals.get(method, zero),
        }

    logged_receipts = OrderEvent.objects.filter(
        kind="verify_payment", financial_amount__gte=0, financial_currency=Refund.CURRENCY,
        financial_method__in=Order.Payment.values,
    ).values("order_id")
    legacy = Order.objects.filter(
        Q(events__kind="verify_payment")
        | Q(payment_status__in=(Order.PaymentStatus.VERIFIED, Order.PaymentStatus.REFUND_PENDING, Order.PaymentStatus.REFUNDED))
        | Q(status__in=("paid", "shipped")),
    ).exclude(pk__in=logged_receipts)
    return {
        "currency": Refund.CURRENCY, "transfers": transfers,
        "total": {column: sum((row[column] for row in transfers.values()), zero)
                  for column in ("incoming", "outgoing", "net", "pending")},
        "unknown_incoming_orders": legacy.order_by("pk").values_list("pk", flat=True).distinct(),
        "open_cases": FinancialCase.objects.filter(resolved_at__isnull=True).select_related("order").order_by("created_at"),
        "uncertain_refunds": pending.filter(state=Refund.State.UNCERTAIN).count(),
    }
