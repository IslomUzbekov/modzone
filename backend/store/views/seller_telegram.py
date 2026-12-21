import hashlib
import json
from datetime import timedelta
from secrets import compare_digest, token_urlsafe
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.conf import settings
from django.contrib.admin.models import CHANGE, LogEntry
from django.contrib.auth.models import User
from django.contrib.contenttypes.models import ContentType
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, authentication_classes, permission_classes, renderer_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.renderers import JSONRenderer

from store.models import Order, SellerSession, SellerTelegramInvitation, SellerTelegramLink
from store.services.store_identity import require_store_identity
from store.services.telegram_identity import telegram_id
from store.services.order_lifecycle import TRANSITIONS
from store.services.store_roles import has_staff_permission
from .seller_auth import SellerAuthentication, issue_seller_session, private_response, seller_enabled
from .seller_base import StrictFields, require_permission
from .seller_orders import allowed_employee


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class GatewayUnavailable(ValueError):
    pass


def value(name):
    return getattr(settings, name, "")


def gateway_enabled():
    endpoint = urlsplit(value("MODZONE_SELLER_GATEWAY"))
    origin = urlsplit(value("MODZONE_SELLER_ORIGIN"))
    trusted_transport = endpoint.scheme == "https" or (
        getattr(settings, "SYNTHETIC_STORE", False) and endpoint.scheme == "http" and endpoint.hostname == "gateway"
    )
    opted_in = getattr(settings, "SYNTHETIC_STORE", False) or getattr(settings, "MODZONE_SELLER_TELEGRAM_VERIFIED", False)
    return bool(opted_in and trusted_transport and endpoint.hostname and not endpoint.username and not endpoint.password
                and endpoint.path in {"", "/"} and not endpoint.query and not endpoint.fragment
                and origin.scheme == "https" and origin.hostname and len(value("MODZONE_SELLER_GATEWAY_CREDENTIAL")) >= 32)


def gateway_command(action, payload):
    if not gateway_enabled():
        raise GatewayUnavailable
    target = value("MODZONE_SELLER_GATEWAY").rstrip("/") + "/v1/store/" + action + "/"
    request = Request(
        target, data=json.dumps(payload).encode(), method="POST",
        headers={"Content-Type": "application/json", "X-Modzone-Store": str(require_store_identity()),
                 "Authorization": "Bearer " + value("MODZONE_SELLER_GATEWAY_CREDENTIAL")},
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=4) as response:
            data = json.loads(response.read(16385))
            if not isinstance(data, dict):
                raise GatewayUnavailable
            return data
    except (URLError, OSError, ValueError):
        raise GatewayUnavailable from None


def verify_identity(init_data, audience):
    origin = value("MODZONE_SELLER_ORIGIN")
    ticket = gateway_command("issue", {"init_data": init_data, "origin": origin, "audience": audience}).get("ticket")
    if not isinstance(ticket, str) or len(ticket) != 43:
        raise GatewayUnavailable
    return telegram_id(gateway_command("redeem", {"ticket": ticket, "origin": origin, "audience": audience}).get("telegram_id"))


def audit_link(actor, employee, action):
    LogEntry.objects.create(user=actor, content_type=ContentType.objects.get_for_model(User), object_id=str(employee.pk),
                            object_repr=employee.get_username()[:200], action_flag=CHANGE, change_message=action)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@renderer_classes([JSONRenderer])
def summary(request):
    credential = value("MODZONE_SELLER_GATEWAY_CREDENTIAL")
    supplied = request.headers.get("Authorization", "")
    if (not gateway_enabled() or not request_origin(request) or not supplied.isascii()
            or not compare_digest(supplied, "Bearer " + credential)):
        return invalid()
    try:
        identity = telegram_id(request.data.get("telegram_id"))
    except (ValueError, AttributeError):
        return invalid()
    linked = SellerTelegramLink.objects.select_related("employee").filter(telegram_id=identity).first()
    if not linked or not seller_enabled(linked.employee):
        return invalid()
    count = (Order.objects.filter(status__in=TRANSITIONS).count()
             if has_staff_permission(linked.employee, "store.view_order") else None)
    return private_response({"active_orders": count})


class ProofInput(StrictFields, serializers.Serializer):
    init_data = serializers.CharField(max_length=8192, trim_whitespace=False, write_only=True)


class LinkInput(ProofInput):
    invitation = serializers.RegexField(r"^[A-Za-z0-9_-]{43}$", write_only=True)


def request_origin(request):
    return request.build_absolute_uri("/").rstrip("/") == value("MODZONE_SELLER_ORIGIN")


def invalid():
    return private_response({"code": "telegram_access_unavailable"}, 403)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@renderer_classes([JSONRenderer])
def login(request):
    try:
        SessionAuthentication().enforce_csrf(request)
    except PermissionDenied:
        return invalid()
    proof = ProofInput(data=request.data)
    if not request_origin(request) or not gateway_enabled() or not proof.is_valid():
        return invalid()
    try:
        identity = verify_identity(proof.validated_data["init_data"], "seller")
        linked = SellerTelegramLink.objects.select_related("employee").filter(telegram_id=identity).first()
        if not linked or not seller_enabled(linked.employee):
            return invalid()
        with transaction.atomic():
            employee = User.objects.select_for_update().get(pk=linked.employee_id)
            if not seller_enabled(employee) or not SellerTelegramLink.objects.filter(
                employee=employee, telegram_id=identity,
            ).exists():
                return invalid()
            return issue_seller_session(request, employee)
    except (ValueError, User.DoesNotExist):
        return invalid()


@api_view(["POST"])
@authentication_classes([SellerAuthentication])
@permission_classes([IsAuthenticated])
@renderer_classes([JSONRenderer])
@transaction.atomic
def invite(request, pk):
    require_permission(request, "assign_store_roles")
    employee = get_object_or_404(User.objects.select_for_update(), pk=pk, is_staff=True, is_active=True)
    allowed_employee(request.user, employee)
    if not request_origin(request) or not gateway_enabled():
        return invalid()
    token = token_urlsafe(32)
    SellerTelegramInvitation.objects.update_or_create(employee=employee, defaults={
        "digest": hashlib.sha256(token.encode()).hexdigest(), "expires_at": timezone.now() + timedelta(minutes=15),
        "redeemed_at": None,
    })
    audit_link(request.user, employee, "seller_telegram_invitation")
    return private_response({"invitation": token}, 201)


@api_view(["POST"])
@authentication_classes([SellerAuthentication])
@permission_classes([IsAuthenticated])
@renderer_classes([JSONRenderer])
def link(request):
    proof = LinkInput(data=request.data)
    if not request_origin(request) or not gateway_enabled() or not proof.is_valid():
        return invalid()
    key = hashlib.sha256(proof.validated_data["invitation"].encode()).hexdigest()
    try:
        if not SellerTelegramInvitation.objects.filter(
            employee=request.user, digest=key, redeemed_at__isnull=True, expires_at__gt=timezone.now()
        ).exists():
            return invalid()
        identity = verify_identity(proof.validated_data["init_data"], "link")
        with transaction.atomic():
            employee = User.objects.select_for_update().get(pk=request.user.pk)
            invitation = SellerTelegramInvitation.objects.select_for_update().filter(
                employee=employee, digest=key, redeemed_at__isnull=True, expires_at__gt=timezone.now()
            ).first()
            if not invitation or not seller_enabled(employee):
                return invalid()
            prior = SellerTelegramLink.objects.filter(employee=employee).values_list("telegram_id", flat=True).first()
            SellerTelegramLink.objects.update_or_create(employee=employee, defaults={"telegram_id": identity})
            if prior is not None and prior != identity:
                gateway_command("route", {"telegram_id": prior, "enabled": False})
                SellerSession.objects.filter(employee=employee).exclude(pk=request.auth.pk).delete()
            gateway_command("route", {"telegram_id": identity, "enabled": True})
            invitation.redeemed_at = timezone.now()
            invitation.save(update_fields=("redeemed_at",))
            audit_link(request.user, employee, "seller_telegram_link")
    except (ValueError, IntegrityError, User.DoesNotExist):
        return invalid()
    return private_response({"linked": True})
