"""Only a disposable local PostgreSQL cluster; never read .env."""

from .base import *  # noqa: F403

SECRET_KEY = "recovery-tests-only-not-a-real-secret"
DEBUG = False
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
TEST_HOST = os.environ.get("SHOESTORE_TEST_HOST", "127.0.0.1")
TEST_PORT = int(os.environ["SHOESTORE_TEST_PORT"])

if not 1024 <= TEST_PORT <= 65535:
    raise ValueError("Invalid test PostgreSQL port")

if TEST_PORT == 5432 and TEST_HOST != "modzone-test-db":
    raise ValueError("Port 5432 is allowed only for the isolated test database")

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": "postgres",
        "USER": "shoestore_recovery_test",
        "PASSWORD": "",
        "HOST": TEST_HOST,
        "PORT": str(TEST_PORT),
        "TEST": {"NAME": "test_shoestore_recovery"},
    }
}

CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
