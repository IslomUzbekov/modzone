from uuid import UUID
import re

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403


def required(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise ImproperlyConfigured(f"{name} is required")
    return value


DEBUG = False
SECRET_KEY = required("SECRET_KEY")
if len(SECRET_KEY) < 50 or len(set(SECRET_KEY)) < 5 or SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("SECRET_KEY must be a long, independent random secret")

try:
    MODZONE_STORE_UUID = UUID(required("MODZONE_STORE_UUID"))
except ValueError as error:
    raise ImproperlyConfigured("MODZONE_STORE_UUID must be a UUID") from error
if not MODZONE_STORE_UUID.int:
    raise ImproperlyConfigured("MODZONE_STORE_UUID must be nonzero")

ALLOWED_HOSTS = [item.strip().lower() for item in required("ALLOWED_HOSTS").split(",")]
if any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host) for host in ALLOWED_HOSTS):
    raise ImproperlyConfigured("Use explicit host names in ALLOWED_HOSTS")

DATABASES["default"].update({field: required(f"DB_{field}") for field in ("NAME", "USER", "PASSWORD", "HOST")})
if DATABASES["default"]["PASSWORD"] == SECRET_KEY:
    raise ImproperlyConfigured("Use separate database and application secrets")
if os.environ.get("MODZONE_LOAD_DOTENV") not in (None, "", "0"):
    raise ImproperlyConfigured("Production settings require injected configuration")

SESSION_COOKIE_NAME = f"modzone_{MODZONE_STORE_UUID.hex}"
CSRF_COOKIE_NAME = f"modzone_csrf_{MODZONE_STORE_UUID.hex}"
SESSION_COOKIE_DOMAIN = None
CSRF_COOKIE_DOMAIN = None
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
if os.environ.get("MODZONE_TRUST_PROXY_SSL") == "1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

MEDIA_ROOT = Path(required("MODZONE_MEDIA_ROOT"))
STATIC_ROOT = Path(required("MODZONE_STATIC_ROOT"))
if not MEDIA_ROOT.is_absolute() or not STATIC_ROOT.is_absolute() or MEDIA_ROOT == STATIC_ROOT:
    raise ImproperlyConfigured("Provide separate absolute static and public media roots")

SYNTHETIC_STORE = os.environ.get("MODZONE_SYNTHETIC_STORE") == "1"
if SYNTHETIC_STORE:
    MODZONE_DEMO_NOTIFY = False
    if os.environ.get("TELEGRAM_BOT_TOKEN") or TELEGRAM_OIDC_CLIENT_ID or TELEGRAM_OIDC_CLIENT_SECRET:
        raise ImproperlyConfigured("Synthetic deployment must not use live Telegram credentials")
    TELEGRAM_BOT_TOKEN = required("MODZONE_SYNTHETIC_BOT_TOKEN")
    if not re.fullmatch(r"synthetic-[a-zA-Z0-9_-]{16,}", TELEGRAM_BOT_TOKEN):
        raise ImproperlyConfigured("Expected an explicitly synthetic bot fixture")
else:
    TELEGRAM_BOT_TOKEN = required("TELEGRAM_BOT_TOKEN")

# This cache stores only process-local responses. Customer sessions use PostgreSQL.
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
