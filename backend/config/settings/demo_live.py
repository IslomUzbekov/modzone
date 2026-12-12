"""HTTPS-only, allowlisted Mini App backed by the isolated demo database."""
import os
import re

from django.core.exceptions import ImproperlyConfigured
from django.core.management.utils import get_random_secret_key
from dotenv import dotenv_values

from .demo import *  # noqa: F403

host = os.environ.get("MODZONE_DEMO_HOST", "").strip().lower()
if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ngrok(?:-free)?\.(?:app|dev)", host):
    raise ImproperlyConfigured("Set MODZONE_DEMO_HOST to the assigned ngrok hostname without scheme.")

bot = os.environ.get("MODZONE_DEMO_BOT_USERNAME", "").strip()
if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{4,31}", bot):
    raise ImproperlyConfigured("Set MODZONE_DEMO_BOT_USERNAME to the verified username without @.")

TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN") or dotenv_values(
    BASE_DIR / ".env", interpolate=False,
).get("TELEGRAM_BOT_TOKEN")
if not TELEGRAM_BOT_TOKEN:
    raise ImproperlyConfigured("Configure TELEGRAM_BOT_TOKEN locally in backend/.env.")

allowed = [value.strip() for value in os.environ.get("MODZONE_DEMO_TELEGRAM_IDS", "").split(",") if value.strip()]
if any(not re.fullmatch(r"[1-9][0-9]{0,15}", value) or int(value) >= 2**52 for value in allowed):
    raise ImproperlyConfigured("MODZONE_DEMO_TELEGRAM_IDS must contain comma-separated positive Telegram user IDs.")

MODZONE_DEMO_TELEGRAM_IDS = frozenset(map(int, allowed))
MODZONE_DEMO_NOTIFY = os.environ.get("MODZONE_DEMO_NOTIFY") == "1"
MODZONE_DEMO_BOT_USERNAME = bot
SECRET_KEY = os.environ.get("MODZONE_DEMO_SECRET_KEY") or get_random_secret_key()
DEBUG = False
ALLOWED_HOSTS = [host]
CSRF_TRUSTED_ORIGINS = [f"https://{host}"]
SECURE_PROXY_SSL_HEADER = ("MODZONE_PROXY_SCHEME", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_NAME = "__Host-modzone_demo_session"
CSRF_COOKIE_NAME = "__Host-modzone_demo_csrf"
ROOT_URLCONF = "config.demo_live_urls"
MIDDLEWARE = ["config.demo_access.NgrokHTTPS", *MIDDLEWARE, "config.demo_access.TelegramDemoAccess"]
