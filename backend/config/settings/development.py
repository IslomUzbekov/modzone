# config/settings/development.py
import os

os.environ.setdefault("MODZONE_LOAD_DOTENV", "1")

from .base import *

# Local development only
DEBUG = True
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "backend"]

SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
