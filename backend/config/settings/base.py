import os
from pathlib import Path

from dotenv import load_dotenv

# Isolated test and demo settings never load a local secrets file.
if (os.environ.get('MODZONE_LOAD_DOTENV') == '1'
        and os.environ.get('DJANGO_SETTINGS_MODULE') not in {'config.settings.test', 'config.settings.demo', 'config.settings.demo_live', 'config.settings.production'}):
    load_dotenv(Path(__file__).resolve().parents[2] / '.env')

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parents[2]


# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/4.2/howto/deployment/checklist/

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.environ.get('SECRET_KEY', '')

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = os.environ.get('DEBUG', 'false').lower() == 'true'

ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get('ALLOWED_HOSTS', '').split(',')
    if host.strip()
]


# Application definition

INSTALLED_APPS = [
    # Системные приложения Django
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Historical app labels and migrations are preserved.
    'store.apps.StoreConfig',

    # Сторонние библиотеки
    'rest_framework',            # Django REST Framework для создания API
    'corsheaders',               # Для разрешения запросов от frontend (CORS)
]

MODZONE_SELLER_ORIGIN = os.environ.get("MODZONE_SELLER_ORIGIN", "").strip().rstrip("/")
MODZONE_SELLER_GATEWAY = os.environ.get("MODZONE_SELLER_GATEWAY", "").strip().rstrip("/")
MODZONE_SELLER_GATEWAY_CREDENTIAL = os.environ.get("MODZONE_SELLER_GATEWAY_CREDENTIAL", "")
MODZONE_SELLER_TELEGRAM_VERIFIED = os.environ.get("MODZONE_SELLER_TELEGRAM_VERIFIED") == "1"

MIDDLEWARE = [
    "store.middleware_seller.seller_origin",
    'corsheaders.middleware.CorsMiddleware',   # Обработка CORS
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'config.middleware.AdminLocaleMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

AUTH_USER_MODEL = 'auth.User'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

CACHES = {
    'default': {
        'BACKEND': 'django_redis.cache.RedisCache',
        'LOCATION': 'redis://127.0.0.1:6379/1',
        # можно использовать другие базы: /0, /1 и т.п.
        "OPTIONS": {
            "CLIENT_CLASS": "django_redis.client.DefaultClient",
        }
    }
}

# Database
# https://docs.djangoproject.com/en/4.2/ref/settings/#databases

DATABASES = {
    # using postgersql
    'default': {
        'ENGINE': 'django.db.backends.postgresql_psycopg2',
        'NAME': os.environ.get('DB_NAME', ''),
        'USER': os.environ.get('DB_USER', ''),
        'PASSWORD': os.environ.get('DB_PASSWORD', ''),
        'HOST': os.environ.get('DB_HOST', '127.0.0.1'),
        'PORT': os.environ.get('DB_PORT', '5432'),
    }
    # using sqlite3
    # 'default': {
    #     'ENGINE': 'django.db.backends.sqlite3',
    #     'NAME': BASE_DIR / 'db.sqlite3',
    # }
}

# Password validation
# https://docs.djangoproject.com/en/4.2/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.'
        'UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.'
        'MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.'
        'CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.'
        'NumericPasswordValidator',
    },
]

# Настройки Django REST Framework
REST_FRAMEWORK = {
    # Сессия сотрудника; Telegram-вход добавляется отдельным этапом.
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.SessionAuthentication',
    ],

    # По умолчанию доступ только для авторизованных пользователей
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
}

# Internationalization
# https://docs.djangoproject.com/en/4.2/topics/i18n/

LANGUAGE_CODE = 'ru'
LANGUAGES = [('ru', 'Русский'), ('uz', 'O‘zbekcha (lotin)')]
LANGUAGE_COOKIE_NAME = 'modzone_admin_language'
LANGUAGE_COOKIE_PATH = '/admin/'
LANGUAGE_COOKIE_SAMESITE = 'Lax'

TIME_ZONE = 'UTC'

USE_I18N = True
LOCALE_PATHS = [BASE_DIR / 'locale']

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/4.2/howto/static-files/

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'static'

# Default primary key field type
# https://docs.djangoproject.com/en/4.2/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Same-origin deployment; cross-origin access is not enabled.
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOW_CREDENTIALS = True

# Storefront and /api share the same HTTPS origin in production.
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_OIDC_CLIENT_ID = os.environ.get("TELEGRAM_OIDC_CLIENT_ID", "")
TELEGRAM_OIDC_CLIENT_SECRET = os.environ.get("TELEGRAM_OIDC_CLIENT_SECRET", "")
TELEGRAM_OIDC_REDIRECT_URI = os.environ.get("TELEGRAM_OIDC_REDIRECT_URI", "")
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG

# Keep query parameters, including OAuth callbacks and customer searches, out of Django access logs.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"request_query": {"()": "config.request_logging.RequestQueryFilter"}},
    "formatters": {"http": {"()": "django.utils.log.ServerFormatter", "format": "[{server_time}] {message}", "style": "{"}},
    "handlers": {"safe_server": {
        "class": "logging.StreamHandler", "filters": ["request_query"], "formatter": "http",
    }},
    "loggers": {"django.server": {"handlers": ["safe_server"], "level": "INFO", "propagate": False}},
}
