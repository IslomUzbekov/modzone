
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.admin.views.decorators import staff_member_required
from django.urls import include, path
from django.views.decorators.http import require_POST

from store.views import health
from django.views.i18n import set_language

urlpatterns = [
    path("health/live/", health.live),
    path("health/ready/", health.ready),
    path(
        'admin/set-language/', staff_member_required(require_POST(set_language)),
        name='admin_set_language',
    ),
    path("admin/", admin.site.urls),
    path("api/", include("store.urls")),
]

# Serve uploaded media files in local development only.
if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT,
    )
