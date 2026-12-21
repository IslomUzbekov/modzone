from .test import *  # noqa: F403

ROOT_URLCONF = "seller_gateway.urls"
INSTALLED_APPS = ["seller_gateway"]
MIDDLEWARE = []
DATABASES["default"]["TEST"]["NAME"] = "modzone_gateway_test"
SELLER_GATEWAY_STORES = {}
SELLER_GATEWAY_BOT_TOKEN = "synthetic-gateway-tests"
SELLER_GATEWAY_WEBHOOK_SECRET = "synthetic-webhook-tests"
SELLER_GATEWAY_SYNTHETIC = True
