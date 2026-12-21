from decimal import Decimal

from django.db import connection, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.urls import reverse
from rest_framework import serializers
from rest_framework.exceptions import MethodNotAllowed
from rest_framework.response import Response

from store.models import (
    Category, Product, ProductImage, ProductReview, ProductSizeChart, ProductVariant,
    Promotion, ReviewPhoto, StorefrontBrand, StorefrontCollection, StoreSettings, normalize_color,
)
from store.services.checkout import OrderError
from store.services.store_roles import STOCK_REASONS, adjust_stock, audit_variant

from .reviews import read_review_photo, validated_image
from .seller_base import (
    SellerView, StrictFields, input_data, require_permission, run_once, version_error, version_response,
)


class CatalogSerializer(StrictFields, serializers.ModelSerializer):
    def save(self, **kwargs):
        attrs = {**self.validated_data, **kwargs}
        instance = self.instance or self.Meta.model()
        many = {}
        for name, value in attrs.items():
            if self.Meta.model._meta.get_field(name).many_to_many:
                many[name] = value
            else:
                setattr(instance, name, value)
        instance.full_clean()
        instance.save()
        for name, value in many.items():
            getattr(instance, name).set(value)
        self.instance = instance
        return instance

    def validate_image(self, value):
        return validated_image(value)

    def validate_logo(self, value):
        return validated_image(value)


class CategorySerializer(CatalogSerializer):
    class Meta:
        model = Category
        fields = ("id", "name", "name_uz", "slug", "parent")


class ProductSerializer(CatalogSerializer):
    class Meta:
        model = Product
        fields = ("id", "name", "name_uz", "description", "description_uz", "category", "audience", "is_published")


class VariantSerializer(CatalogSerializer):
    currency = serializers.CharField(default="UZS", read_only=True)

    class Meta:
        model = ProductVariant
        fields = ("id", "product", "size", "color", "sku", "price", "compare_at_price", "stock_qty", "is_active", "currency")
        read_only_fields = ("price", "compare_at_price", "stock_qty")

    def validate(self, attrs):
        if self.instance and "product" in attrs:
            if attrs["product"].pk != self.instance.product_id:
                raise serializers.ValidationError({"product": "Changing product is not supported."})
        if self.instance and "color" in attrs:
            previous = normalize_color(self.instance.color)
            if previous and previous != normalize_color(attrs["color"]):
                product = self.instance.product
                used = any(normalize_color(c) == previous for c in product.images.values_list("color", flat=True))
                remains = any(normalize_color(c) == previous for c in product.variants.exclude(
                    pk=self.instance.pk,
                ).values_list("color", flat=True))
                if used and not remains:
                    raise serializers.ValidationError({"color": "Reassign images of this color first."})
        return attrs


class NewVariantSerializer(VariantSerializer):
    class Meta(VariantSerializer.Meta):
        read_only_fields = ("stock_qty",)


class ImageSerializer(CatalogSerializer):
    class Meta:
        model = ProductImage
        fields = ("id", "product", "image", "alt", "sort_order", "color")

    def validate(self, attrs):
        if self.instance and "product" in attrs and attrs["product"].pk != self.instance.product_id:
            raise serializers.ValidationError({"product": "Changing product is not supported."})
        return attrs


class ChartSerializer(CatalogSerializer):
    columns = serializers.ListField(child=serializers.CharField(max_length=32), min_length=1, max_length=12)
    rows = serializers.ListField(
        child=serializers.ListField(child=serializers.CharField(max_length=32), min_length=1, max_length=12),
        min_length=1, max_length=50,
    )

    class Meta:
        model = ProductSizeChart
        fields = ("id", "product", "columns", "rows")

    def validate(self, attrs):
        columns = attrs.get("columns", getattr(self.instance, "columns", []))
        rows = attrs.get("rows", getattr(self.instance, "rows", []))
        if not columns or any(len(row) != len(columns) for row in rows):
            raise serializers.ValidationError({"rows": "Each row must match the column count."})
        if self.instance and "product" in attrs and attrs["product"].pk != self.instance.product_id:
            raise serializers.ValidationError({"product": "Changing product is not supported."})
        return attrs


class BrandSerializer(CatalogSerializer):
    class Meta:
        model = StorefrontBrand
        fields = (
            "name", "logo", "tagline", "tagline_uz", "theme_id", "primary", "accent", "audiences",
            "contact_phone", "contact_address", "contact_telegram", "contact_hours", "contact_terms",
            "show_categories", "show_new", "show_best", "show_deals",
        )


class SettingsSerializer(CatalogSerializer):
    currency = serializers.CharField(default="UZS", read_only=True)

    class Meta:
        model = StoreSettings
        fields = (
            "pickup_enabled", "pickup_details", "delivery_mode", "coverage", "fixed_fee",
            "transfer_enabled", "transfer_instructions", "currency",
        )


class PromotionSerializer(CatalogSerializer):
    class Meta:
        model = Promotion
        fields = ("id", "name", "name_uz", "subtitle", "subtitle_uz", "image", "link",
                  "is_published", "sort_order", "starts_at", "ends_at")


class CollectionSerializer(CatalogSerializer):
    class Meta:
        model = StorefrontCollection
        fields = ("id", "name", "name_uz", "products", "kind", "is_published", "show_home", "sort_order")


class ReviewSerializer(CatalogSerializer):
    photos = serializers.SerializerMethodField()

    def get_photos(self, obj):
        return [{"id": photo.pk, "url": reverse("store:seller-review-photo", args=[photo.pk])}
                for photo in obj.photos.all()]

    class Meta:
        model = ProductReview
        fields = ("id", "product", "rating", "text", "status", "seller_response", "created_at", "updated_at", "photos")
        read_only_fields = ("product", "rating", "text", "created_at", "updated_at")


RESOURCES = {
    "categories": CategorySerializer, "products": ProductSerializer, "variants": VariantSerializer,
    "images": ImageSerializer, "size-charts": ChartSerializer, "promotions": PromotionSerializer,
    "collections": CollectionSerializer, "reviews": ReviewSerializer,
}
RELATED_PRODUCTS = {"variants", "images", "size-charts"}
PERMISSION_MODELS = {"size-charts": "product"}


def filter_catalog(request, queryset, resource):
    query = request.query_params
    search = query.get("search", "").strip()[:150]
    if resource in {"categories", "products", "promotions", "collections"} and search:
        queryset = queryset.filter(Q(name__icontains=search) | Q(name_uz__icontains=search))
    if resource == "variants" and search:
        queryset = queryset.filter(sku__icontains=search)
    if resource == "variants" and "max_stock" in query:
        field = serializers.IntegerField(min_value=0, max_value=2**31 - 1)
        queryset = queryset.filter(stock_qty__lte=field.run_validation(query["max_stock"]))
    if resource in (RELATED_PRODUCTS | {"reviews"}) and "product" in query:
        field = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
        queryset = queryset.filter(product_id=field.run_validation(query["product"]))
    if resource == "products" and "published" in query:
        queryset = queryset.filter(is_published=serializers.BooleanField().run_validation(query["published"]))
    if resource == "reviews" and "status" in query:
        status = serializers.ChoiceField(ProductReview.Status.values).run_validation(query["status"])
        queryset = queryset.filter(status=status)
    return queryset


def require_resource(request, resource, operation, serializer):
    name = PERMISSION_MODELS.get(resource, serializer.Meta.model._meta.model_name)
    if resource == "size-charts" and operation == "add":
        operation = "change"
    require_permission(request, f"{operation}_{name}")


def lock_parent(resource, instance):
    if resource == "categories":
        with connection.cursor() as cursor:
            cursor.execute("LOCK TABLE store_category IN SHARE ROW EXCLUSIVE MODE")
    elif resource in RELATED_PRODUCTS:
        Product.objects.select_for_update().only("pk").get(pk=instance.product_id)


class CatalogResource(SellerView):
    def get(self, request, resource, pk=None):
        serializer = RESOURCES[resource]
        require_resource(request, resource, "view", serializer)
        queryset = serializer.Meta.model.objects.order_by("pk")
        if pk is not None:
            obj = get_object_or_404(queryset, pk=pk)
            return version_response(serializer(obj).data)
        if resource == "collections":
            queryset = queryset.prefetch_related("products")
        if resource == "reviews":
            queryset = queryset.prefetch_related("photos")
        return self.paginated(request, filter_catalog(request, queryset, resource), lambda obj: serializer(obj).data)

    @transaction.atomic
    def post(self, request, resource, pk=None):
        if pk is not None or resource == "reviews":
            raise MethodNotAllowed("POST")
        serializer = RESOURCES[resource]
        require_resource(request, resource, "add", serializer)
        if resource == "variants":
            require_permission(request, "change_variant_price")
            serializer = NewVariantSerializer
        data = serializer(data=request.data)
        data.is_valid(raise_exception=True)
        if resource in RELATED_PRODUCTS:
            Product.objects.select_for_update().only("pk").get(pk=data.validated_data["product"].pk)
        instance = data.save()
        if resource == "variants":
            audit_variant(request.user, instance, "price", None, instance.price)
        return version_response(data.data, status=201)

    @transaction.atomic
    def patch(self, request, resource, pk=None):
        if pk is None:
            raise MethodNotAllowed("PATCH")
        serializer = RESOURCES[resource]
        require_resource(request, resource, "change", serializer)
        queryset = serializer.Meta.model.objects.all()
        probe = get_object_or_404(queryset, pk=pk)
        lock_parent(resource, probe)
        obj = get_object_or_404(queryset.select_for_update(), pk=pk)
        stale = version_error(request, serializer(obj).data)
        if stale is not None:
            return stale
        data = serializer(obj, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return version_response(data.data)


    @transaction.atomic
    def delete(self, request, resource, pk=None):
        if resource != "images" or pk is None:
            raise MethodNotAllowed("DELETE")
        require_permission(request, "delete_productimage")
        probe = get_object_or_404(ProductImage, pk=pk)
        lock_parent(resource, probe)
        image = get_object_or_404(ProductImage.objects.select_for_update(), pk=pk)
        stale = version_error(request, ImageSerializer(image).data)
        if stale is not None:
            return stale
        image.delete()
        return Response(status=204)


class SellerReviewPhoto(SellerView):
    def get(self, request, pk):
        require_permission(request, "change_productreview")
        return read_review_photo(get_object_or_404(ReviewPhoto, pk=pk))


class StoreConfig(SellerView):
    def get(self, request, kind):
        serializer = {"settings": SettingsSerializer, "brand": BrandSerializer}[kind]
        require_permission(request, "view_" + serializer.Meta.model._meta.model_name)
        model = serializer.Meta.model
        return version_response(serializer(model.objects.filter(pk=1).first() or model()).data)

    @transaction.atomic
    def patch(self, request, kind):
        serializer = {"settings": SettingsSerializer, "brand": BrandSerializer}[kind]
        require_permission(request, "change_" + serializer.Meta.model._meta.model_name)
        obj, _ = serializer.Meta.model.objects.select_for_update().get_or_create(pk=1)
        stale = version_error(request, serializer(obj).data)
        if stale is not None:
            return stale
        data = serializer(obj, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return version_response(data.data)


class StockInput(StrictFields, serializers.Serializer):
    expected = serializers.IntegerField(min_value=0, max_value=2**31 - 1)
    stock = serializers.IntegerField(min_value=0, max_value=2**31 - 1)
    reason = serializers.ChoiceField(choices=sorted(STOCK_REASONS))


def price_field(*, allow_null=False):
    return serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal(0), allow_null=allow_null)


class PriceInput(StrictFields, serializers.Serializer):
    expected_price = price_field()
    expected_compare_at_price = price_field(allow_null=True)
    price = price_field()
    compare_at_price = price_field(allow_null=True)


def update_price(pk, actor, expected_price, expected_compare_at_price, price, compare_at_price):
    probe = get_object_or_404(ProductVariant, pk=pk)
    lock_parent("variants", probe)
    variant = get_object_or_404(ProductVariant.objects.select_for_update(), pk=pk)
    if (variant.price, variant.compare_at_price) != (expected_price, expected_compare_at_price):
        raise OrderError("stale_price")
    if (variant.price, variant.compare_at_price) != (price, compare_at_price):
        before = (variant.price, variant.compare_at_price)
        variant.price, variant.compare_at_price = price, compare_at_price
        variant.save(update_fields=("price", "compare_at_price"))
        audit_variant(actor, variant, "price", before, (price, compare_at_price))
    return variant


class VariantOperation(SellerView):
    def post(self, request, pk, operation):
        if operation == "stock":
            require_permission(request, "adjust_variant_stock")
            payload = input_data(StockInput, request)
            change = adjust_stock
        else:
            require_permission(request, "change_variant_price")
            payload = input_data(PriceInput, request)
            change = update_price
        data = run_once(request, [operation, pk], payload, lambda: dict(
            VariantSerializer(change(pk, request.user, **payload)).data,
        ))
        return Response(data)
