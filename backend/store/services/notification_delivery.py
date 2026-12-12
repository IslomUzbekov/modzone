import json
from datetime import timedelta
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from store.models import OrderNotification, TelegramProfile

MAX_ATTEMPTS = 5


def _send(chat_id, text):
    request = Request(
        f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage",
        data=json.dumps({"chat_id": chat_id, "text": text}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=8) as response:
            return json.loads(response.read(65537))
    except HTTPError as error:
        # Only explicit Bot API rejections can be retried without risking duplicate delivery.
        if error.code in {400, 403, 429}:
            try:
                return json.loads(error.read(65537))
            finally:
                error.close()
        error.close()
        raise


@transaction.atomic
def _claim():
    row = OrderNotification.objects.select_for_update(skip_locked=True, of=("self",)).filter(
        state=OrderNotification.State.PENDING, available_at__lte=timezone.now(),
    ).select_related("recipient", "event__order").order_by("pk").first()
    if not row:
        return None
    recipient = row.recipient
    allowed = getattr(settings, "MODZONE_DEMO_TELEGRAM_IDS", None)
    if (not recipient.can_message or not getattr(recipient, row.preference, False)
            or (allowed is not None and recipient.telegram_id not in allowed)
            or recipient.user_id != row.event.order.user_id):
        row.state = OrderNotification.State.DISCARDED
    else:
        row.state = OrderNotification.State.SENDING
        row.attempts += 1
    row.save(update_fields=["state", "attempts"])
    return row


def dispatch_one():
    if not settings.TELEGRAM_BOT_TOKEN or not getattr(settings, "MODZONE_DEMO_NOTIFY", True):
        return False
    row = _claim()
    if row is None:
        return False
    if row.state == OrderNotification.State.DISCARDED:
        return True

    order = row.event.order
    # The message has no contact, address, line items, price, or payment instructions.
    ru = row.recipient.notification_language == "ru"
    if row.event.kind == "created":
        text = (f"Заказ {order.number} принят. Детали в магазине."
                if ru else f"{order.number} buyurtma qabul qilindi. Tafsilotlar do‘konda.")
    else:
        text = (f"По заказу {order.number} есть обновление. Детали в магазине."
                if ru else f"{order.number} buyurtma yangilandi. Tafsilotlar do‘konda.")

    try:
        result = _send(row.recipient.telegram_id, text)
    except (OSError, ValueError):
        row.state = OrderNotification.State.UNCERTAIN
    else:
        if not isinstance(result, dict):
            row.state = OrderNotification.State.UNCERTAIN
        elif result.get("ok") is True:
            row.state = OrderNotification.State.SENT
        elif result.get("ok") is False and result.get("error_code") == 429 and row.attempts < MAX_ATTEMPTS:
            params = result.get("parameters")
            delay = params.get("retry_after") if isinstance(params, dict) else None
            row.state = OrderNotification.State.PENDING
            row.available_at = timezone.now() + timedelta(seconds=delay if type(delay) is int and 0 < delay < 86400 else 60)
        elif result.get("ok") is False and result.get("error_code") in {400, 403, 429}:
            row.state = OrderNotification.State.FAILED
            if result.get("error_code") == 403:
                TelegramProfile.objects.filter(pk=row.recipient_id).update(can_message=False)
        else:
            row.state = OrderNotification.State.UNCERTAIN
    row.save(update_fields=["state", "available_at"])
    return True
