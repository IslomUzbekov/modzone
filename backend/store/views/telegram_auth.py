import hashlib
import hmac
import json
import re
import secrets
import time
from base64 import b64encode, urlsafe_b64encode
from datetime import timedelta
from urllib.parse import parse_qsl, urlencode, urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4

import jwt
from django.conf import settings
from django.contrib.auth import login, logout
from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect, JsonResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET, require_POST

from store.models import TelegramLoginProof, TelegramProfile

ISSUER = "https://oauth.telegram.org"
MAX_AGE = 300
RETURN_ROUTES = frozenset({"/checkout", "/orders", "/profile", "/notifications"})
jwks = jwt.PyJWKClient(f"{ISSUER}/.well-known/jwks.json", timeout=5)


class LoginError(ValueError):
    pass


def telegram_id(value):
    if type(value) is not int or not 0 < value < 2**52:
        raise LoginError
    return value


def validate_init_data(raw, bot_token):
    if not isinstance(raw, str) or not 0 < len(raw) <= 8192:
        raise LoginError
    pairs = parse_qsl(raw, strict_parsing=True, max_num_fields=30, errors="strict")
    fields = dict(pairs)
    if len(fields) != len(pairs) or any(
        not re.fullmatch(r"[a-z_]+", key) or "\n" in value or "\r" in value
        for key, value in pairs
    ):
        raise LoginError
    digest = fields.pop("hash", "")
    if not re.fullmatch(r"[0-9a-f]{64}", digest):
        raise LoginError
    canonical = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    key = hmac.digest(b"WebAppData", bot_token.encode(), "sha256")
    if not hmac.compare_digest(hmac.new(key, canonical.encode(), hashlib.sha256).hexdigest(), digest):
        raise LoginError
    auth_date = int(fields.get("auth_date", ""))
    if not 0 <= time.time() - auth_date <= MAX_AGE:
        raise LoginError
    data = json.loads(fields.get("user", "null"))
    if not isinstance(data, dict):
        raise LoginError
    return telegram_id(data.get("id")), data, digest


def _name(value):
    return value.strip()[:150] if isinstance(value, str) else ""


def _profile(request, identifier, first, last="", subject=None, can_message=False):
    if request.user.is_authenticated and not TelegramProfile.objects.filter(
        user=request.user, telegram_id=identifier,
    ).exists():
        raise LoginError
    profile, _ = TelegramProfile.objects.get_or_create(
        telegram_id=identifier,
        defaults={"user": lambda: User.objects.create_user(
            username=f"telegram_{uuid4().hex}", first_name=_name(first), last_name=_name(last),
        )},
    )
    user = User.objects.select_for_update().get(pk=profile.user_id)
    profile = TelegramProfile.objects.select_for_update().filter(pk=profile.pk, telegram_id=identifier).first()
    if profile is None or not user.is_active or user.is_staff or user.is_superuser:
        raise LoginError
    profile.user = user
    changed = []
    if subject:
        if profile.browser_subject and profile.browser_subject != subject:
            raise LoginError
        if not profile.browser_subject:
            profile.browser_subject = subject
            changed.append("browser_subject")
    if can_message and not profile.can_message:
        profile.can_message = True
        changed.append("can_message")
    if changed:
        profile.save(update_fields=changed)
    return profile


def _oidc_configured():
    try:
        uri = urlsplit(settings.TELEGRAM_OIDC_REDIRECT_URI)
    except ValueError:
        return False
    return bool(
        settings.TELEGRAM_OIDC_CLIENT_ID and settings.TELEGRAM_OIDC_CLIENT_SECRET
        and uri.scheme == "https" and uri.netloc and not uri.username
        and not uri.query and not uri.fragment and uri.path == "/api/auth/oidc/callback/"
    )


def _session_data(request):
    profile = TelegramProfile.objects.filter(user_id=request.user.pk).first() if request.user.is_authenticated else None
    allowed = getattr(settings, "MODZONE_DEMO_TELEGRAM_IDS", None)
    if allowed is not None and profile and profile.telegram_id not in allowed:
        logout(request)
        profile = None
    return {
        "user": {"name": request.user.get_full_name()} if profile else None,
        "welcome_completed": profile.welcome_completed if profile else None,
        "csrf": get_token(request),
        "oidc_available": _oidc_configured(),
    }


@require_GET
@never_cache
def session(request):
    return JsonResponse(_session_data(request))


@require_POST
@csrf_protect
@never_cache
def complete_welcome(request):
    if not request.user.is_authenticated:
        return JsonResponse({"code": "sign_in"}, status=403)
    profiles = TelegramProfile.objects.filter(user=request.user)
    allowed = getattr(settings, "MODZONE_DEMO_TELEGRAM_IDS", None)
    if allowed is not None:
        profiles = profiles.filter(telegram_id__in=allowed)
    if not profiles.update(welcome_completed=True):
        return JsonResponse({"code": "sign_in"}, status=403)
    return JsonResponse({"completed": True})


@require_POST
@csrf_protect
@never_cache
def mini_login(request):
    if not settings.TELEGRAM_BOT_TOKEN:
        return JsonResponse({"code": "unconfigured"}, status=503)
    try:
        body = json.loads(request.body)
        if not isinstance(body, dict):
            raise LoginError
        identifier, data, digest = validate_init_data(body.get("init_data"), settings.TELEGRAM_BOT_TOKEN)
        allowed = getattr(settings, "MODZONE_DEMO_TELEGRAM_IDS", None)
        if allowed is not None and identifier not in allowed:
            return JsonResponse({"code": "telegram_demo_access_required"}, status=403)
        with transaction.atomic():
            profile = _profile(
                request, identifier, data.get("first_name"), data.get("last_name"),
                can_message=data.get("allows_write_to_pm") is True,
            )
            if request.user.pk != profile.user_id:
                now = timezone.now()
                TelegramLoginProof.objects.filter(expires_at__lt=now).delete()
                TelegramLoginProof.objects.create(digest=digest, expires_at=now + timedelta(seconds=MAX_AGE))
    except (IntegrityError, ValueError):
        return JsonResponse({"code": "invalid_telegram_login"}, status=400)
    if request.user.pk != profile.user_id:
        login(request, profile.user, backend="django.contrib.auth.backends.ModelBackend")
    return JsonResponse(_session_data(request))


@require_POST
@csrf_protect
@never_cache
def sign_out(request):
    logout(request)
    return JsonResponse(_session_data(request))


def _login_destination(requested):
    if isinstance(requested, str) and (requested in RETURN_ROUTES or re.fullmatch(
        r"(?:/orders/[1-9]\d{0,14}|/checkout\?buy=[1-9]\d{0,14}\.[1-9]\d{0,14}\.[1-9]\d{0,2}\.[a-f0-9]{32})",
        requested,
        flags=re.ASCII,
    )):
        return requested
    return "/checkout"


@require_POST
@csrf_protect
@never_cache
def oidc_start(request):
    if not _oidc_configured():
        return JsonResponse({"code": "unconfigured"}, status=503)
    try:
        body = json.loads(request.body) if request.body else {}
    except ValueError:
        return JsonResponse({"code": "invalid_request"}, status=400)
    requested = body.get("return_to") if isinstance(body, dict) else None
    destination = _login_destination(requested)
    flow = {
        "state": secrets.token_urlsafe(32), "nonce": secrets.token_urlsafe(32),
        "verifier": secrets.token_urlsafe(48), "started": int(time.time()), "return_to": destination,
    }
    request.session["telegram_oidc"] = flow
    challenge = urlsafe_b64encode(hashlib.sha256(flow["verifier"].encode()).digest()).decode().rstrip("=")
    params = {
        "client_id": settings.TELEGRAM_OIDC_CLIENT_ID,
        "redirect_uri": settings.TELEGRAM_OIDC_REDIRECT_URI,
        "response_type": "code", "scope": "openid profile",
        "state": flow["state"], "nonce": flow["nonce"],
        "code_challenge": challenge, "code_challenge_method": "S256",
    }
    return JsonResponse({"url": f"{ISSUER}/auth?{urlencode(params)}"})


def exchange_code(code, verifier):
    client = settings.TELEGRAM_OIDC_CLIENT_ID
    secret = settings.TELEGRAM_OIDC_CLIENT_SECRET
    credentials = b64encode(f"{client}:{secret}".encode()).decode()
    data = urlencode({
        "grant_type": "authorization_code", "code": code, "client_id": client,
        "code_verifier": verifier, "redirect_uri": settings.TELEGRAM_OIDC_REDIRECT_URI,
    }).encode()
    request = Request(f"{ISSUER}/token", data=data, headers={
        "Authorization": f"Basic {credentials}",
        "Content-Type": "application/x-www-form-urlencoded",
    })
    with urlopen(request, timeout=5) as response:
        return json.loads(response.read(65537))["id_token"]


def validate_id_token(token, nonce):
    if not isinstance(token, str) or len(token) > 16384:
        raise LoginError
    if jwt.get_unverified_header(token).get("alg") != "RS256":
        raise LoginError
    claims = jwt.decode(
        token, jwks.get_signing_key_from_jwt(token).key, algorithms=["RS256"],
        issuer=ISSUER, audience=settings.TELEGRAM_OIDC_CLIENT_ID,
        options={"require": ["iss", "aud", "exp", "iat", "sub", "nonce"], "strict_aud": True},
    )
    if claims["nonce"] != nonce or not 0 < len(claims["sub"]) <= 255:
        raise LoginError
    return claims


@require_GET
@never_cache
def oidc_callback(request):
    flow = request.session.get("telegram_oidc")
    code = request.GET.get("code", "")
    state = request.GET.get("state", "")
    if not _oidc_configured() or not flow or not code or len(code) > 4096 or not state.isascii() or not (
        hmac.compare_digest(state, flow["state"]) and 0 <= time.time() - flow["started"] <= MAX_AGE
    ):
        return HttpResponseRedirect("/checkout?login=failed")
    request.session.pop("telegram_oidc", None)
    destination = _login_destination(flow.get("return_to"))
    try:
        claims = validate_id_token(exchange_code(code, flow["verifier"]), flow["nonce"])
        with transaction.atomic():
            profile = _profile(request, telegram_id(claims.get("id")), claims.get("name"), subject=claims["sub"])
    except (IntegrityError, ValueError, TypeError, KeyError, OSError, jwt.PyJWTError):
        return HttpResponseRedirect(destination + ("&" if "?" in destination else "?") + "login=failed")
    login(request, profile.user, backend="django.contrib.auth.backends.ModelBackend")
    return HttpResponseRedirect(destination)
