from django.conf import settings
from django.http import HttpResponse, HttpResponseNotFound
from django.urls import include, path, re_path
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe
from django.views.static import serve

build = settings.BASE_DIR.parent / "frontend" / "demo_build"


@require_safe
@never_cache
def storefront(request):
    index = build / "index.html"
    if not index.is_file():
        return HttpResponseNotFound()
    config = f'<meta name="modzone-telegram-bot" content="{settings.MODZONE_DEMO_BOT_USERNAME}">'
    return HttpResponse(index.read_text(encoding="utf-8").replace("</head>", config + "</head>", 1))


urlpatterns = [
    path("api/", include("store.urls")),
    re_path(r"^(?P<path>static/(?:js|css|media)/[^/]+\.(?:js|css|jpg|png|webp|svg|ttf|woff2?)|modzone\.svg)$",
            serve, {"document_root": build}),
    re_path(r"^media/(?P<path>demo19b/pexels-[0-9]+\.webp)$",
            serve, {"document_root": settings.MEDIA_ROOT}),
    re_path(r"^(?:catalog|cart|checkout|orders|profile|notifications|order-success|(?:product|category)/[0-9]+)/?$|^$",
            storefront),
]
