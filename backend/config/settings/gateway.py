import json
import os

SECRET_KEY = os.environ["SECRET_KEY"]
DEBUG = False
ALLOWED_HOSTS = os.environ["GATEWAY_ALLOWED_HOSTS"].split(",")
ROOT_URLCONF = "seller_gateway.urls"
INSTALLED_APPS = ["seller_gateway"]
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware"]
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "no-referrer"
DATA_UPLOAD_MAX_MEMORY_SIZE = 16384
DATABASES = {"default": {
    "ENGINE": "django.db.backends.postgresql",
    **{key: os.environ["GATEWAY_DB_" + key] for key in ("HOST", "NAME", "USER", "PASSWORD", "PORT")},
}}
SELLER_GATEWAY_STORES = json.loads(os.environ.get("GATEWAY_STORES_JSON", "{}"))
SELLER_GATEWAY_BOT_TOKEN = os.environ.get("GATEWAY_BOT_TOKEN", "")
SELLER_GATEWAY_WEBHOOK_SECRET = os.environ.get("GATEWAY_WEBHOOK_SECRET", "")
SELLER_GATEWAY_SYNTHETIC = False
