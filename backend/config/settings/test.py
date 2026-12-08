"""Only a disposable local PostgreSQL cluster; never read .env."""
from .base import *  # noqa: F403

SECRET_KEY = 'recovery-tests-only-not-a-real-secret'
DEBUG = False
ALLOWED_HOSTS = ['testserver', 'localhost', '127.0.0.1']
TEST_PORT = int(os.environ['SHOESTORE_TEST_PORT'])
if not 1024 <= TEST_PORT <= 65535 or TEST_PORT == 5432:
    raise ValueError('Use a separate disposable PostgreSQL port, never 5432')
DATABASES = {'default': {
    'ENGINE': 'django.db.backends.postgresql',
    'NAME': 'postgres',
    'USER': 'shoestore_recovery_test',
    'PASSWORD': '',
    'HOST': '127.0.0.1',
    'PORT': str(TEST_PORT),
    'TEST': {'NAME': 'test_shoestore_recovery'},
}}
CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
