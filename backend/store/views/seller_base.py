import hashlib
import json
from uuid import UUID

from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError, transaction
from rest_framework import serializers
from rest_framework.exceptions import APIException, NotFound, PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from store.models import SellerOperation
from store.services.checkout import OrderError
from store.services.store_roles import has_staff_permission

from .seller_auth import SellerAuthentication


class SellerPage(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


class SellerView(APIView):
    authentication_classes = [SellerAuthentication]
    permission_classes = [IsAuthenticated]
    renderer_classes = [JSONRenderer]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response

    def handle_exception(self, error):
        if isinstance(error, ObjectDoesNotExist):
            error = NotFound()
        if isinstance(error, OrderError):
            return Response({"code": error.code}, status=403 if error.code == "forbidden" else 409)
        if isinstance(error, ValidationError):
            fields = getattr(error, "message_dict", {"non_field_errors": error.messages})
            return Response({"code": "invalid_fields", "fields": fields}, status=400)
        if isinstance(error, IntegrityError):
            cause = getattr(error.__cause__, "diag", None)
            if getattr(cause, "constraint_name", None):
                return Response({"code": "data_conflict"}, status=409)
        response = super().handle_exception(error)
        if isinstance(error, serializers.ValidationError):
            response.data = {"code": "invalid_fields", "fields": response.data}
        elif isinstance(error, APIException):
            response.data = {"code": error.default_code}
        elif response.status_code == 404:
            response.data = {"code": "not_found"}
        return response

    def paginated(self, request, queryset, serialize):
        paginator = SellerPage()
        page = paginator.paginate_queryset(queryset, request)
        return paginator.get_paginated_response([serialize(item) for item in page])


def require_permission(request, codename):
    if not has_staff_permission(request.user, "store." + codename):
        raise PermissionDenied()


class StrictFields:
    def to_internal_value(self, data):
        if hasattr(data, "keys"):
            extra = set(data.keys()) - {name for name, field in self.fields.items() if not field.read_only}
            if extra:
                raise serializers.ValidationError({name: "Field not writable." for name in sorted(extra)})
        return super().to_internal_value(data)


def input_data(serializer, request):
    incoming = serializer(data=request.data)
    incoming.is_valid(raise_exception=True)
    return incoming.validated_data


def content_digest(payload):
    return hashlib.sha256(json.dumps(
        payload, cls=DjangoJSONEncoder, sort_keys=True, separators=(",", ":"),
    ).encode()).hexdigest()


def version_response(data, *, status=200):
    return Response(data, status=status, headers={"ETag": '"' + content_digest(data) + '"'})


def version_error(request, data):
    supplied = request.headers.get("If-Match")
    if not supplied:
        return Response({"code": "version_required"}, status=428)
    if supplied != '"' + content_digest(data) + '"':
        return Response({"code": "stale_version"}, status=412)
    return None


def operation_key(request):
    try:
        return UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError:
        raise serializers.ValidationError({"Idempotency-Key": "UUID required."}) from None


@transaction.atomic
def run_once(request, resource, payload, operation):
    key = operation_key(request)
    digest = content_digest([resource, payload])
    entry, created = SellerOperation.objects.select_for_update().get_or_create(
        pk=key, defaults={"employee": request.user, "digest": digest},
    )
    if not created:
        if entry.employee_id != request.user.pk or entry.digest != digest:
            raise OrderError("idempotency_conflict")
        return entry.response
    entry.response = operation()
    entry.save(update_fields=("response",))
    return entry.response
