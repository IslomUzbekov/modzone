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


class ProductVariantSerializer(serializers.ModelSerializer):
    color_key = serializers.SerializerMethodField()

    def get_color_key(self, obj):
        return normalize_color(obj.color)

    class Meta:
        model = ProductVariant
        fields = ("id", "sku", "size", "color", "color_key", "price", "stock_qty")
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
    image = serializers.SerializerMethodField()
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
            "stock",
            "created_at",
            "currency",
            "variants",
            "images",
        )
        read_only_fields = fields

    def get_price(self, obj):
        prices = [variant.price for variant in obj.public_variants]
        return format(min(prices), ".2f") if prices else None

    def get_stock(self, obj):
        return sum(variant.stock_qty for variant in obj.public_variants)

    def get_image(self, obj):
        first = next(iter(obj.images.all()), None)
        image = first.image if first else obj.image
        if not image:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(image.url) if request else image.url
