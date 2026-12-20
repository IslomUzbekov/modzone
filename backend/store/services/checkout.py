import hashlib
import json
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import transaction

from store.services.order_events import record_event
from store.models import Order, OrderItem, Product, ProductVariant, StoreSettings


class OrderError(ValueError):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def store_settings():
    return StoreSettings.objects.filter(pk=1).first() or StoreSettings()


def delivery_offer(settings):
    if settings.delivery_mode == StoreSettings.DeliveryMode.QUOTE:
        return {"fee": None, "zone": settings.coverage}
    if not settings.coverage.strip():
        return None
    if settings.delivery_mode == StoreSettings.DeliveryMode.FREE:
        return {"fee": Decimal(0), "zone": settings.coverage}
    if settings.delivery_mode == StoreSettings.DeliveryMode.FIXED and settings.fixed_fee and settings.fixed_fee > 0:
        return {"fee": settings.fixed_fee, "zone": settings.coverage}
    return None


@transaction.atomic
def place_order(user, key, data):
    rows = sorted(data["items"], key=lambda item: item["variant_id"])
    intent = {field: value for field, value in data.items()
              if field not in {"expected_subtotal", "expected_delivery_fee"}}
    canonical = json.dumps({**intent, "items": rows}, ensure_ascii=False, sort_keys=True)
    digest = hashlib.sha256(canonical.encode()).hexdigest()

    # Serialize retries by buyer without reserving stock twice.
    if not User.objects.select_for_update().only("is_active").get(pk=user.pk).is_active:
        raise OrderError("customer_inactive")
    previous = Order.objects.filter(user=user, idempotency_key=key).first()
    if previous:
        if previous.request_digest != digest:
            raise OrderError("idempotency_conflict")
        return previous, False

    settings = store_settings()
    fulfillment = data["fulfillment"]
    pickup = terms = ""
    fee = Decimal(0)
    if fulfillment == Order.Fulfillment.PICKUP:
        pickup = settings.pickup_details.strip()
        if not settings.pickup_enabled or not pickup:
            raise OrderError("fulfillment_unavailable")
    else:
        offer = delivery_offer(settings)
        if offer is None:
            raise OrderError("fulfillment_unavailable")
        if not data["address"]:
            raise OrderError("address_required")
        if offer["fee"] is not None and data["delivery_zone"] != offer["zone"]:
            raise OrderError("delivery_zone_changed")
        terms, fee = offer["zone"], offer["fee"]

    payment = data["payment_method"]
    instructions = ""
    if payment == Order.Payment.TRANSFER:
        instructions = settings.transfer_instructions.strip()
        if not settings.transfer_enabled or not instructions:
            raise OrderError("payment_unavailable")

    requested = {row["variant_id"]: row["quantity"] for row in rows}
    product_ids = ProductVariant.objects.filter(pk__in=requested).values_list("product_id", flat=True)
    products = {
        product.pk: product for product in Product.objects.select_for_update()
        .filter(pk__in=product_ids).order_by("pk")
    }
    variants = list(ProductVariant.objects.select_for_update().filter(pk__in=requested).order_by("pk"))
    if len(variants) != len(requested):
        raise OrderError("variant_unavailable")
    items = []
    for variant in variants:
        product = products.get(variant.product_id)
        quantity = requested[variant.pk]
        if not product or not product.is_published or not variant.is_active:
            raise OrderError("variant_unavailable")
        if variant.stock_qty < quantity:
            raise OrderError("insufficient_stock")
        items.append(OrderItem(
            product=product, variant=variant, quantity=quantity, price=variant.price,
            line_subtotal=variant.price * quantity, product_name=product.get_localized_name(data["language"]),
            color=variant.color, size=variant.size,
        ))
        variant.stock_qty -= quantity

    subtotal = sum((item.line_subtotal for item in items), Decimal(0))
    if subtotal != data["expected_subtotal"] or fee != data["expected_delivery_fee"]:
        raise OrderError("quote_changed")
    order = Order.objects.create(
        user=user, idempotency_key=key, request_digest=digest, status=Order.Status.CREATED,
        customer_name=data["customer_name"], phone=data["phone"], comment=data["comment"],
        fulfillment=fulfillment, address=data["address"] if not pickup else "",
        pickup_details=pickup, delivery_terms=terms, delivery_fee=fee, subtotal=subtotal,
        total_price=None if fee is None else subtotal + fee,
        payment_method=payment, payment_status=Order.PaymentStatus.UNPAID,
        transfer_instructions=instructions,
    )
    for item in items:
        item.order = order
    OrderItem.objects.bulk_create(items)
    ProductVariant.objects.bulk_update(variants, ["stock_qty"])
    record_event(order, "created", user, preference="notify_confirmation")
    return order, True
