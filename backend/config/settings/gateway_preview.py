from .gateway import *  # noqa: F403

if not SELLER_GATEWAY_BOT_TOKEN.startswith("synthetic-") or DATABASES["default"]["NAME"] != "gateway_preview":
    raise RuntimeError("Use an isolated synthetic gateway")
SELLER_GATEWAY_SYNTHETIC = True
