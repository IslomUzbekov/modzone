from urllib.parse import urlsplit

from django.conf import settings
from django.http import JsonResponse


def seller_origin(get_response):
    def middleware(request):
        expected = getattr(settings, "MODZONE_SELLER_ORIGIN", "")
        if expected and request.path_info.startswith("/api/seller/v1/"):
            if request.build_absolute_uri("/").rstrip("/") != expected:
                return JsonResponse({"code": "not_found"}, status=404, headers={"Cache-Control":"private, no-store"})
        if expected and urlsplit(expected).netloc == request.get_host() and request.path_info.startswith("/api/"):
            if not request.path_info.startswith("/api/seller/v1/"):
                return JsonResponse({"code": "not_found"}, status=404)
        return get_response(request)

    return middleware
