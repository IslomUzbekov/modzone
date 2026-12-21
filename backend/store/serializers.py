from decimal import Decimal, ROUND_HALF_UP

from rest_framework import serializers

from .models import (
    Category,
    Product,
    ProductImage,
    ProductVariant,
    normalize_color,
)


def get_catalog_language(context):
    request = context.get("request")

    if request is None:
        return "ru"

    language = request.query_params.get("lang", "ru")
    language = language.strip().lower()

    return language if language in ("ru", "uz") else "ru"


class CategorySerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()

    def get_name(self, obj):
        language = get_catalog_language(self.context)
        return obj.get_localized_name(language)

    class Meta:
        model = Category
        fields = ("id", "name", "slug", "parent")
        read_only_fields = fields


def discount_percent(variant):
    original = variant.compare_at_price
    if original is None or original <= variant.price:
        return None
    return int((original - variant.price) * 100 / original) or None


class ProductVariantSerializer(serializers.ModelSerializer):
    color_key = serializers.SerializerMethodField()
    discount_percent = serializers.SerializerMethodField()

    def get_discount_percent(self, obj):
        return discount_percent(obj)

    def get_color_key(self, obj):
        return normalize_color(obj.color)

    class Meta:
        model = ProductVariant
        fields = ("id", "sku", "size", "color", "color_key", "price", "stock_qty", "compare_at_price", "discount_percent")
        read_only_fields = fields


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ("id", "image", "alt", "color")
        read_only_fields = fields


class ProductSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()

    def get_name(self, obj):
        language = get_catalog_language(self.context)
        return obj.get_localized_name(language)

    def get_description(self, obj):
        language = get_catalog_language(self.context)
        return obj.get_localized_description(language)

    variants = ProductVariantSerializer(
        source="public_variants",
        many=True,
        read_only=True,
    )
    images = ProductImageSerializer(many=True, read_only=True)
    price = serializers.SerializerMethodField()
    stock = serializers.SerializerMethodField()
    compare_at_price = serializers.SerializerMethodField()
    discount_percent = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    review_average = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()
    currency = serializers.CharField(default="UZS", read_only=True)

    class Meta:
        model = Product
        fields = (
            "id",
            "name",
            "description",
            "price",
            "image",
            "category",
            "audience",
            "stock",
            "compare_at_price",
            "discount_percent",
            "created_at",
            "currency",
            "variants",
            "images",
            "review_average",
            "review_count",
        )
        read_only_fields = fields

    def get_review_average(self, obj):
        average = getattr(obj, "review_average", None)
        if average is None:
            return None
        return float(Decimal(str(average)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))

    def get_review_count(self, obj):
        return getattr(obj, "review_count", None) or 0

    def _display_variant(self, obj):
        return min(obj.public_variants, key=lambda variant: (variant.stock_qty <= 0, variant.price, variant.pk), default=None)

    def get_price(self, obj):
        variant = self._display_variant(obj)
        return format(variant.price, ".2f") if variant else None

    def get_compare_at_price(self, obj):
        variant = self._display_variant(obj)
        return format(variant.compare_at_price, ".2f") if variant and variant.stock_qty > 0 and variant.compare_at_price is not None else None

    def get_discount_percent(self, obj):
        variant = self._display_variant(obj)
        return discount_percent(variant) if variant and variant.stock_qty > 0 else None

    def get_stock(self, obj):
        return sum(variant.stock_qty for variant in obj.public_variants)

    def get_image(self, obj):
        first = next(iter(obj.images.all()), None)
        image = first.image if first else obj.image
        if not image:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(image.url) if request else image.url


class ProductDetailSerializer(ProductSerializer):
    size_chart = serializers.SerializerMethodField()

    class Meta(ProductSerializer.Meta):
        fields = ProductSerializer.Meta.fields + ("size_chart",)
        read_only_fields = fields

    def get_size_chart(self, obj):
        chart = getattr(obj, "size_chart", None)
        return None if chart is None else {"unit": "cm", "columns": chart.columns, "rows": chart.rows}


class ProductCardSerializer(ProductSerializer):
    class Meta(ProductSerializer.Meta):
        fields = ("id", "name", "price", "image", "stock", "compare_at_price", "discount_percent", "review_average", "review_count")
        read_only_fields = fields
