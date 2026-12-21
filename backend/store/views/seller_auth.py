from datetime import timedelta
from secrets import token_urlsafe

from django.conf import settings
from django.contrib.auth import authenticate
from django.db import transaction
from django.middleware.csrf import get_token, rotate_token
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework import serializers
from rest_framework.authentication import BaseAuthentication, SessionAuthentication
from rest_framework.decorators import api_view, authentication_classes, permission_classes, renderer_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response

from store.models import SellerLoginLimit, SellerSession
from store.services.store_roles import group_name
from store.services.store_identity import public_store_id

SESSION_LIFETIME = timedelta(hours=8)
THROTTLE_WINDOW = timedelta(minutes=15)


def cookie_name():
    return settings.SESSION_COOKIE_NAME.removeprefix("__Host-") + "_seller"


def token_digest(token):
    return salted_hmac("modzone.seller.session", token, algorithm="sha256").hexdigest()


def seller_enabled(user):
    return bool(
        user and user.is_active and user.is_staff and not user.is_superuser
        and not user.groups.filter(name=group_name("platform")).exists()
    )


class SellerAuthentication(BaseAuthentication):
    def authenticate_header(self, request):
        return "Session"

    def authenticate(self, request):
        token = request.COOKIES.get(cookie_name(), "")
        if len(token) != 43:
            return None
        entry = SellerSession.objects.select_related("employee").filter(
            pk=token_digest(token), expires_at__gt=timezone.now(),
        ).first()
        if not entry or not seller_enabled(entry.employee) or not constant_time_compare(
            entry.password_marker, entry.employee.get_session_auth_hash(),
        ):
            return None
        SessionAuthentication().enforce_csrf(request)
        return entry.employee, entry


class Credentials(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=4096, trim_whitespace=False, write_only=True)


@transaction.atomic
def take_login_attempt(request, username):
    # REMOTE_ADDR is a trusted transport attribute. Behind the proxy the
    # source limit is shared, with an additional limit per account.
    now = timezone.now()
    source = request.META.get("REMOTE_ADDR") or "unknown"
    scopes = {"source:" + source: 60, "account:" + username.casefold(): 8}
    SellerLoginLimit.objects.filter(expires_at__lte=now).delete()
    for scope, limit in scopes.items():
        key = salted_hmac("modzone.seller.throttle", scope, algorithm="sha256").hexdigest()
        counter, _ = SellerLoginLimit.objects.select_for_update().get_or_create(
            pk=key, defaults={"expires_at": now + THROTTLE_WINDOW},
        )
        if counter.attempts >= limit:
            return False
        counter.attempts += 1
        counter.save(update_fields=("attempts",))
    return True


def session_data(request, employee):
    from .seller_telegram import gateway_enabled

    return {
        "telegram_available": gateway_enabled(),
        "telegram_sdk": gateway_enabled() and not getattr(settings, "SYNTHETIC_STORE", False),
        "employee": None if employee is None else {
            "id": employee.pk,
            "username": employee.get_username(),
            "capabilities": sorted(p for p in employee.get_all_permissions() if p.startswith("store.")),
        },
        "csrf_token": get_token(request._request),
    }


def private_response(data=None, status=200):
    return Response(data, status=status, headers={"Cache-Control": "private, no-store"})


@api_view(["GET"])
@authentication_classes([SellerAuthentication])
@permission_classes([AllowAny])
@renderer_classes([JSONRenderer])
def session(request):
    employee = request.user if request.user.is_authenticated else None
    return private_response(session_data(request, employee))


@api_view(["GET"])
@authentication_classes([SellerAuthentication])
@permission_classes([IsAuthenticated])
@renderer_classes([JSONRenderer])
def identity(request):
    return private_response({"id": public_store_id(), "languages": ["ru", "uz"]})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@renderer_classes([JSONRenderer])
def login(request):
    try:
        SessionAuthentication().enforce_csrf(request)
    except PermissionDenied:
        return private_response({"code": "csrf_failed"}, 403)
    credentials = Credentials(data=request.data)
    if not credentials.is_valid():
        return private_response({"code": "invalid_credentials"}, 400)
    if not take_login_attempt(request, credentials.validated_data["username"]):
        response = private_response({"code": "login_throttled"}, 429)
        response["Retry-After"] = str(int(THROTTLE_WINDOW.total_seconds()))
        return response
    employee = authenticate(request._request, **credentials.validated_data)
    if not seller_enabled(employee):
        return private_response({"code": "invalid_credentials"}, 401)
    return issue_seller_session(request, employee)


def issue_seller_session(request, employee):
    token = token_urlsafe(32)
    now = timezone.now()
    with transaction.atomic():
        SellerSession.objects.filter(expires_at__lte=now).delete()
        old = request.COOKIES.get(cookie_name(), "")
        if len(old) == 43:
            SellerSession.objects.filter(pk=token_digest(old)).delete()
        SellerSession.objects.create(
            digest=token_digest(token), employee=employee,
            password_marker=employee.get_session_auth_hash(), expires_at=now + SESSION_LIFETIME,
        )
    rotate_token(request._request)
    response = private_response(session_data(request, employee))
    response.set_cookie(
        cookie_name(), token, max_age=int(SESSION_LIFETIME.total_seconds()),
        path="/api/seller/v1/", httponly=True, secure=settings.SESSION_COOKIE_SECURE, samesite="Lax",
    )
    return response


@api_view(["POST"])
@authentication_classes([SellerAuthentication])
@permission_classes([IsAuthenticated])
@renderer_classes([JSONRenderer])
def logout(request, all_sessions=False):
    sessions = SellerSession.objects.filter(employee=request.user)
    if not all_sessions:
        sessions = sessions.filter(pk=request.auth.pk)
    sessions.delete()
    response = private_response(status=204)
    response.delete_cookie(cookie_name(), path="/api/seller/v1/", samesite="Lax")
    return response
