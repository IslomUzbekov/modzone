import hashlib
import json
import re
from datetime import timedelta
from secrets import compare_digest, token_urlsafe
from urllib.parse import urlsplit
from urllib.error import URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_POST

from store.services.telegram_identity import validate_init_data, telegram_id
from .models import Delivery, Proof, Route, Ticket, WebhookUpdate


def reply(data=None, status=200):
    return JsonResponse(data or {}, status=status, headers={"Cache-Control": "private, no-store"})


def body(request):
    if request.content_type != "application/json" or len(request.body) > 16384:
        raise ValueError
    doc = json.loads(request.body)
    if not isinstance(doc, dict):
        raise ValueError
    return doc


def safe_origin(value):
    try:
        addr = urlsplit(value)
        return bool(
            re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?", value)
            and addr.scheme == "https" and addr.hostname and addr.port != 0
        )
    except (TypeError, ValueError):
        return False


def digest(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


def register_context(request):
    store = UUID(request.headers.get("X-Modzone-Store", ""))
    entry = settings.SELLER_GATEWAY_STORES[str(store)]
    raw = request.headers.get("Authorization", "")
    expected = "Bearer " + entry["credential"]
    if (len(entry["credential"]) < 32 or not raw.isascii()
            or not compare_digest(raw, expected) or not safe_origin(entry["origin"])):
        raise ValueError
    return store, entry


def issue(store, entry, payload):
    if not settings.SELLER_GATEWAY_BOT_TOKEN:
        raise ValueError
    audience = payload.get("audience")
    if audience not in {"seller", "link"} or payload.get("origin") != entry["origin"]:
        raise ValueError
    identity, _, proof = validate_init_data(payload["init_data"], settings.SELLER_GATEWAY_BOT_TOKEN)
    now = timezone.now()
    if audience == "seller" and not Route.objects.filter(store=store, telegram_id=identity).exists():
        raise ValueError
    raw = token_urlsafe(32)
    with transaction.atomic():
        Proof.objects.filter(expires_at__lte=now).delete()
        Ticket.objects.filter(expires_at__lte=now).delete()
        Proof.objects.create(digest=proof, expires_at=now + timedelta(minutes=5))
        Ticket.objects.create(digest=digest(raw), store=store, telegram_id=identity, origin=entry["origin"],
                              audience=audience, expires_at=now + timedelta(seconds=45))
    return {"ticket": raw}


@transaction.atomic
def redeem(store, entry, payload):
    raw = payload["ticket"]
    if not isinstance(raw, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", raw):
        raise ValueError
    if payload.get("origin") != entry["origin"] or payload.get("audience") not in {"seller", "link"}:
        raise ValueError
    now = timezone.now()
    ticket = Ticket.objects.select_for_update().filter(
        digest=digest(raw), store=store, origin=entry["origin"], audience=payload["audience"],
        used_at__isnull=True, expires_at__gt=now,
    ).first()
    if not ticket or (ticket.audience == "seller" and not Route.objects.filter(store=store, telegram_id=ticket.telegram_id).exists()):
        raise ValueError
    ticket.used_at = now
    ticket.save(update_fields=("used_at",))
    return {"telegram_id": ticket.telegram_id}


def change_route(store, entry, payload):
    identity = telegram_id(payload["telegram_id"])
    if type(payload["enabled"]) is not bool:
        raise ValueError
    if payload["enabled"]:
        Route.objects.get_or_create(store=store, telegram_id=identity)
    else:
        Route.objects.filter(store=store, telegram_id=identity).delete()
    return {}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def store_summary(entry, identity):
    url = entry["origin"] + "/api/seller/v1/telegram/summary/"
    request = Request(url, data=json.dumps({"telegram_id": identity}).encode(), method="POST",
                      headers={"Content-Type": "application/json", "Authorization": "Bearer " + entry["credential"]})
    try:
        with build_opener(NoRedirect()).open(request, timeout=2) as response:
            data = json.loads(response.read(4096))
            result = data["active_orders"]
            return data if result is None or (type(result) is int and result >= 0) else None
    except (URLError, OSError, ValueError, KeyError, TypeError):
        return None


def send_fixture_message(action):
    # There is no live transport in Stage 17C.
    if not settings.SELLER_GATEWAY_SYNTHETIC:
        raise ValueError
    return action


@transaction.atomic
def notify(store, entry, payload):
    identity = telegram_id(payload["telegram_id"])
    order = payload["order"]
    if (type(order) is not int or not 0 < order < 2**63
            or not Route.objects.filter(store=store, telegram_id=identity).exists()):
        raise ValueError
    _, created = Delivery.objects.get_or_create(store=store, order=order, telegram_id=identity)
    if not created:
        return {"duplicate": True}
    send_fixture_message({
        "method": "sendMessage", "chat_id": identity, "text": f"Новый заказ MZ-{order}",
        "reply_markup": {"inline_keyboard": [[{"text": "Открыть заказ", "web_app": {
            "url": entry["origin"] + "/#/orders/" + str(order),
        }}]]},
    })
    return {"duplicate": False}


@require_POST
def store_command(request, action):
    operations = {"issue": issue, "redeem": redeem, "route": change_route, "notify": notify}
    try:
        store, entry = register_context(request)
        return reply(operations[action](store, entry, body(request)))
    except (KeyError, ValueError, UnicodeError, TypeError, IntegrityError):
        return reply({"code": "gateway_refused"}, 403)


@require_POST
@transaction.atomic
def webhook(request):
    supplied = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    expected = settings.SELLER_GATEWAY_WEBHOOK_SECRET
    if not expected or not supplied.isascii() or not compare_digest(supplied, expected):
        return reply({"code": "gateway_refused"}, 403)
    try:
        update = body(request)
        identifier = update["update_id"]
        if type(identifier) is not int or not 0 <= identifier < 2**63:
            raise ValueError
        event = update.get("message")
        if not isinstance(event, dict):
            return reply()
        user = telegram_id(event["from"]["id"])
        if event["chat"]["type"] != "private" or event["chat"]["id"] != user:
            return reply()
        command = str(event.get("text", "")).split(maxsplit=1)[0:1]
        if not command or command[0] not in {"/start", "/stores", "/settings", "/summary"}:
            return reply()
        if not WebhookUpdate.objects.get_or_create(pk=identifier)[1]:
            return reply({"duplicate": True})
        stores = []
        summaries = []
        for store in Route.objects.filter(telegram_id=user).values_list("store", flat=True):
            entry = settings.SELLER_GATEWAY_STORES.get(str(store))
            if entry and safe_origin(entry["origin"]):
                data = store_summary(entry, user)
                if data is None:
                    continue
                stores.append([{"text": entry["name"], "web_app": {"url": entry["origin"] + "/"}}])
                if data["active_orders"] is not None:
                    summaries.append(f'{entry["name"]}: {data["active_orders"]}')
        if command[0] == "/summary":
            message = "\n".join(summaries) or "Данные сейчас недоступны. Откройте панель магазина."
        elif command[0] == "/settings":
            message = "Выберите магазин. Управление доступом находится в панели Seller."
        else:
            message = "Выберите магазин" if stores else "Нет подключённых магазинов."
        action = send_fixture_message({"method":"sendMessage","chat_id":user,"text":message,
                                       "reply_markup":{"inline_keyboard":stores}})
        return reply({"action": action})
    except (KeyError, ValueError, TypeError, UnicodeError):
        transaction.set_rollback(True)
        return reply({"code": "gateway_refused"}, 403)
