import logging

from django.conf import settings

from store.models import OrderEvent, OrderNotification, SellerOrderDispatch, TelegramProfile

logger = logging.getLogger(__name__)


def log_financial_denial(order_id, actor, operation):
    logger.warning("Financial permission denied: order=%s actor=%s operation=%s",
                   order_id, getattr(actor, "pk", None), operation)


PREFERENCES = ("notify_confirmation", "notify_status", "notify_delivery", "notify_marketing")


def record_event(order, kind, actor=None, previous="", amount=None, note="", preference=None, **operation):
    """Call inside the order transaction. The worker only sees committed rows."""
    event = OrderEvent.objects.create(
        order=order, actor=actor, kind=kind, previous_status=previous,
        status=order.status, amount=amount, note=note, **operation,
    )
    if kind == "created" and settings.MODZONE_SELLER_GATEWAY:
        SellerOrderDispatch.objects.create(event=event)
    if preference:
        recipient = TelegramProfile.objects.filter(user_id=order.user_id).first()
        if recipient and recipient.can_message and getattr(recipient, preference):
            OrderNotification.objects.create(event=event, recipient=recipient, preference=preference)
    return event
