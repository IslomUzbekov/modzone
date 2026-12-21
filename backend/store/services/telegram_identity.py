import hashlib
import hmac
import json
import re
import time
from urllib.parse import parse_qsl

MAX_AGE = 300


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
