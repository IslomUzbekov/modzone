from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from store.services.store_identity import require_store_identity


@never_cache
@require_safe
def live(request):
    return JsonResponse({"status": "alive"})


@never_cache
@require_safe
def ready(request):
    try:
        require_store_identity()
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except (ImproperlyConfigured, DatabaseError):
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ready"})
