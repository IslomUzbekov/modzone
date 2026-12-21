from django.views.decorators.cache import never_cache
from decimal import Decimal
from uuid import UUID

from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from store.models import Order, TelegramProfile
from store.services.checkout import OrderError, delivery_offer, place_order, store_settings


class CustomerPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and TelegramProfile.objects.filter(user=request.user).exists()


class CheckoutLine(serializers.Serializer):
    variant_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    quantity = serializers.IntegerField(min_value=1, max_value=2**31 - 1)


class CheckoutInput(serializers.Serializer):
    customer_name = serializers.CharField(max_length=150)
    phone = serializers.RegexField(r"^\+?[0-9][0-9 ().-]{5,30}[0-9]$", max_length=32)
    fulfillment = serializers.ChoiceField(choices=Order.Fulfillment.values)
    address = serializers.CharField(max_length=500, allow_blank=True, default="")
    delivery_zone = serializers.CharField(max_length=500, allow_blank=True, default="", trim_whitespace=False)
    comment = serializers.CharField(max_length=500, allow_blank=True, default="")
    payment_method = serializers.ChoiceField(choices=Order.Payment.values)
    language = serializers.ChoiceField(choices=["ru", "uz"], default="uz")
    expected_subtotal = serializers.DecimalField(max_digits=22, decimal_places=2, min_value=Decimal(0))
    expected_delivery_fee = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal(0), allow_null=True,
    )
    items = CheckoutLine(many=True, allow_empty=False, max_length=100)

    def validate_items(self, items):
        if len({item["variant_id"] for item in items}) != len(items):
            raise serializers.ValidationError("Duplicate variants.")
        return items


def money(value):
    return str(value) if value is not None else None


def order_data(order):
    fields = (
        "status", "payment_status", "fulfillment", "payment_method", "created_at",
        "pickup_details", "delivery_terms", "address", "transfer_instructions",
    )
    return {
        "id": order.pk,
        "number": order.number,
        **{field: getattr(order, field) for field in fields},
        "subtotal": money(order.subtotal),
        "delivery_fee": money(order.delivery_fee),
        "fee_status": ("pending" if order.delivery_fee is None else
                       "pickup" if order.fulfillment == Order.Fulfillment.PICKUP else
                       "free" if not order.delivery_fee else "priced"),
        "total": money(order.total_price),
        "items": [{
            **({"product_id": item.product_id} if order.status == Order.Status.DELIVERED else {}),
            "name": item.product_name, "color": item.color, "size": item.size,
            "quantity": item.quantity, "price": money(item.price),
            "subtotal": money(item.line_subtotal),
        } for item in order.items.all()],
    }


@never_cache
@api_view(["GET"])
@authentication_classes([SessionAuthentication])
@permission_classes([CustomerPermission])
def checkout_options(request):
    settings = store_settings()
    delivery = delivery_offer(settings)
    return Response({
        "pickup": settings.pickup_details if settings.pickup_enabled and settings.pickup_details.strip() else None,
        "delivery": {**delivery, "fee": money(delivery["fee"])} if delivery else None,
        "payments": ["cash", "transfer"] if settings.transfer_enabled and settings.transfer_instructions.strip() else ["cash"],
    })


@never_cache
@api_view(["GET", "POST"])
@authentication_classes([SessionAuthentication])
@permission_classes([CustomerPermission])
def orders(request):
    if request.method == "GET":
        own = Order.objects.filter(user=request.user, idempotency_key__isnull=False)
        return Response([order_data(order) for order in own.prefetch_related("items").order_by("-pk")[:50]])
    try:
        key = UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError:
        return Response({"code": "idempotency_key_required"}, status=400)
    payload = CheckoutInput(data=request.data)
    if not payload.is_valid():
        return Response({"code": "invalid_checkout", "fields": payload.errors}, status=400)
    try:
        order, created = place_order(request.user, key, payload.validated_data)
    except OrderError as error:
        return Response({"code": error.code}, status=409)
    return Response(order_data(order), status=201 if created else 200)


@never_cache
@api_view(["GET"])
@authentication_classes([SessionAuthentication])
@permission_classes([CustomerPermission])
def order_detail(request, pk):
    order = get_object_or_404(Order, user=request.user, pk=pk, idempotency_key__isnull=False)
    return Response(order_data(order))


PUBLIC_EVENTS = set(Order.Status.values) | {
    "confirm_fee", "verify_payment", "mark_attempted", "refund_requested", "refund_confirmed", "refund_withdrawn",
}


@never_cache
@api_view(["GET"])
@authentication_classes([SessionAuthentication])
@permission_classes([CustomerPermission])
def order_timeline(request, pk):
    order = get_object_or_404(Order, user=request.user, pk=pk, idempotency_key__isnull=False)
    events = order.events.filter(kind__in=PUBLIC_EVENTS).order_by("-created_at", "-pk")[:100]
    return Response({"events": [{
        "kind": event.kind, "status": event.status, "payment_status": event.payment_status or None,
        "created_at": event.created_at.isoformat(),
    } for event in reversed(events)]})


@never_cache
@api_view(["GET"])
@authentication_classes([SessionAuthentication])
@permission_classes([CustomerPermission])
def order_receipt(request):
    try:
        key = UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError:
        return Response({"code": "idempotency_key_required"}, status=400)
    order = get_object_or_404(
        Order.objects.prefetch_related("items"), user=request.user, idempotency_key=key,
    )
    return Response(order_data(order))
