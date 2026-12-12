"""Loopback-only Modzone demo, isolated from development credentials."""
import os

from django.core.exceptions import ImproperlyConfigured
from django.core.management.utils import get_random_secret_key
from dotenv import dotenv_values

from .base import *  # noqa: F403

if os.environ.get("MODZONE_DEMO_ENABLED") != "1":
    raise ImproperlyConfigured("Enable the local demo explicitly with MODZONE_DEMO_ENABLED=1.")

demo_password = os.environ.get("MODZONE_DEMO_DB_PASSWORD") or dotenv_values(
    BASE_DIR.parent / ".env.demo", interpolate=False,
).get("POSTGRES_PASSWORD")
if not demo_password:
    raise ImproperlyConfigured("Configure the isolated PostgreSQL password in .env.demo.")

SECRET_KEY = get_random_secret_key()
DEBUG = True
ALLOWED_HOSTS = ["127.0.0.1", "localhost"]
ROOT_URLCONF = "config.demo_urls"
STATIC_URL = "/django-static/"
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": "modzone_demo",
        "USER": "modzone_demo",
        "PASSWORD": demo_password,
        "HOST": "127.0.0.1",
        "PORT": "55434",
    },
}
MEDIA_ROOT = BASE_DIR / "demo_media"
SESSION_COOKIE_NAME = "modzone_demo_session"
CSRF_COOKIE_NAME = "modzone_demo_csrf"
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
CSRF_TRUSTED_ORIGINS = []
TELEGRAM_BOT_TOKEN = ""
TELEGRAM_OIDC_CLIENT_ID = ""
TELEGRAM_OIDC_CLIENT_SECRET = ""
TELEGRAM_OIDC_REDIRECT_URI = ""
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
