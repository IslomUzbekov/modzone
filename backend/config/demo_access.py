from django.conf import settings
from django.http import HttpResponseNotFound, JsonResponse
from django.utils.cache import add_never_cache_headers

from store.models import TelegramProfile


OPEN_API = {"/api/auth/session/", "/api/auth/telegram/", "/api/auth/logout/"}


class NgrokHTTPS:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # ngrok appends its verified value after any client-supplied values.
        scheme = request.META.get("HTTP_X_FORWARDED_PROTO", "").rsplit(",", 1)[-1].strip()
        if request.META.get("REMOTE_ADDR") != "127.0.0.1" or scheme != "https":
            return HttpResponseNotFound()
        request.META["MODZONE_PROXY_SCHEME"] = "https"
        request.get_host()
        return self.get_response(request)


class TelegramDemoAccess:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path_info
        if path.startswith("/api/auth/oidc/"):
            return HttpResponseNotFound()
        protected = path.startswith(("/api/", "/media/")) and path not in OPEN_API
        if protected and (
            not request.user.is_authenticated
            or not TelegramProfile.objects.filter(
                user=request.user, telegram_id__in=settings.MODZONE_DEMO_TELEGRAM_IDS,
            ).exists()
        ):
            response = JsonResponse({"code": "telegram_demo_access_required"}, status=403)
        else:
            response = self.get_response(request)
        if protected:
            add_never_cache_headers(response)
        return response
