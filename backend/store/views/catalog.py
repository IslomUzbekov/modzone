from collections import defaultdict
from decimal import Decimal

from django.db.models import (
    Avg, Case, Count, DecimalField, Exists, ExpressionWrapper, F, Func, JSONField, OuterRef,
    Prefetch, Q, Subquery, Sum, Value, When,
)

from store.audiences import Audience
from rest_framework import serializers
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.viewsets import ReadOnlyModelViewSet

from store.models import Category, Order, OrderItem, Product, ProductReview, ProductVariant, StorefrontBrand, normalize_color
from store.serializers import CategorySerializer, ProductDetailSerializer, ProductSerializer


def completed_sales():
    return OrderItem.objects.filter(
        order__status=Order.Status.DELIVERED, order__idempotency_key__isnull=False,
        product__is_published=True,
    )


def audience_scope(queryset, selected):
    configured = StorefrontBrand.objects.filter(pk=1).exclude(audiences=[])
    own_audience = Func(OuterRef("audience"), function="jsonb_build_array", output_field=JSONField())
    allowed = Q(Exists(configured.filter(audiences__contains=own_audience)))
    if selected in Audience.values:
        selected_enabled = Exists(configured.filter(audiences__contains=[selected]))
        allowed &= Q(audience=selected) | ~Q(selected_enabled)
    return queryset.filter(~Q(Exists(configured)) | Q(audience="") | allowed)


def public_variants():
    return ProductVariant.objects.filter(is_active=True)


def product_cards(queryset, variants):
    reviews = ProductReview.objects.filter(
        product_id=OuterRef("pk"), status=ProductReview.Status.PUBLISHED,
    ).order_by().values("product_id")
    return queryset.annotate(
        review_average=Subquery(reviews.annotate(average=Avg("rating")).values("average")),
        review_count=Subquery(reviews.annotate(total=Count("pk")).values("total")),
    ).prefetch_related(
        Prefetch("variants", queryset=variants, to_attr="public_variants"), "images",
    )


def public_facet_values(field):
    return public_variants().filter(product__is_published=True).exclude(
        **{field: ""},
    ).values_list(field, flat=True).order_by(field).distinct()


def category_tree_ids(category_ids):
    children = defaultdict(list)
    for parent_id, child_id in Category.objects.filter(parent__isnull=False).values_list("parent_id", "pk"):
        children[parent_id].append(child_id)
    seen = set(category_ids)
    pending = list(seen)
    while pending:
        for child_id in children[pending.pop()]:
            if child_id not in seen:
                seen.add(child_id)
                pending.append(child_id)
    return seen


class CatalogPagination(PageNumberPagination):
    page_size = 20


class CatalogFilters(serializers.Serializer):
    category = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    categories = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=2**63 - 1), max_length=40, required=False,
    )
    collection = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    color = serializers.CharField(max_length=160, required=False)
    size = serializers.CharField(max_length=50, required=False)
    colors = serializers.ListField(child=serializers.CharField(max_length=160), max_length=40, required=False)
    sizes = serializers.ListField(child=serializers.CharField(max_length=50), max_length=40, required=False)
    min_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal(0), required=False)
    max_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal(0), required=False)
    availability = serializers.ChoiceField(choices=("in_stock", "out_of_stock"), required=False)
    ordering = serializers.ChoiceField(choices=("newest", "price", "-price", "-discount", "-popularity", "-rating", "-reviews"), required=False)
    audience = serializers.ChoiceField(choices=Audience.values, required=False)
    deals = serializers.BooleanField(required=False)
    min_rating = serializers.IntegerField(min_value=1, max_value=5, required=False)

    def validate(self, attrs):
        if {"min_price", "max_price"} <= attrs.keys() and attrs["min_price"] > attrs["max_price"]:
            raise serializers.ValidationError({"max_price": "Цена ниже минимальной."})
        return attrs


class CategoryViewSet(ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    pagination_class = CatalogPagination
    queryset = Category.objects.order_by("pk")
    serializer_class = CategorySerializer


class ProductViewSet(ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    pagination_class = CatalogPagination
    serializer_class = ProductSerializer
    filter_backends = [SearchFilter]
    search_fields = ["name", "name_uz"]
    queryset = Product.objects.filter(is_published=True).order_by("pk")

    def get_serializer_class(self):
        return ProductDetailSerializer if self.action == "retrieve" else super().get_serializer_class()

    def get_queryset(self):
        queryset = super().get_queryset()
        variants = public_variants()
        if self.action != "list":
            return product_cards(queryset.select_related("size_chart"), variants)

        query = self.request.query_params.dict()
        for field in ("categories", "colors", "sizes"):
            if field in self.request.query_params:
                query[field] = self.request.query_params.getlist(field)
        params = CatalogFilters(data=query)
        params.is_valid(raise_exception=True)
        filters = params.validated_data
        queryset = audience_scope(queryset, filters.get("audience"))
        categories = filters.get("categories", [filters["category"]] if "category" in filters else [])
        if categories:
            queryset = queryset.filter(category_id__in=category_tree_ids(categories))
        if "collection" in filters:
            queryset = queryset.filter(
                storefront_collections__pk=filters["collection"],
                storefront_collections__is_published=True,
            )
        colors = filters.get("colors", [filters["color"]] if "color" in filters else [])
        sizes = filters.get("sizes", [filters["size"]] if "size" in filters else [])
        if colors:
            keys = {normalize_color(color) for color in colors}
            values = [value for value in public_facet_values("color") if normalize_color(value) in keys]
            variants = variants.filter(color__in=values)
        if sizes:
            selected = Q()
            for size in sizes:
                selected |= Q(size__iexact=size)
            variants = variants.filter(selected)
        if "min_price" in filters:
            variants = variants.filter(price__gte=filters["min_price"])
        if "max_price" in filters:
            variants = variants.filter(price__lte=filters["max_price"])
        if filters.get("deals"):
            variants = variants.filter(compare_at_price__isnull=False, stock_qty__gt=0)
        if filters.get("availability") == "in_stock":
            variants = variants.filter(stock_qty__gt=0)
        if filters.get("availability") == "out_of_stock":
            queryset = queryset.filter(~Exists(variants.filter(product_id=OuterRef("pk"), stock_qty__gt=0)))
            variants = variants.filter(stock_qty=0)
        if filters.keys() & {"color", "colors", "size", "sizes", "min_price", "max_price", "availability"} or filters.get("deals"):
            queryset = queryset.filter(Exists(variants.filter(product_id=OuterRef("pk"))))

        queryset = product_cards(queryset, variants)
        if "min_rating" in filters:
            queryset = queryset.filter(review_average__gte=filters["min_rating"])
        order = filters.get("ordering")
        if order == "newest":
            queryset = queryset.order_by("-created_at", "-pk")
        elif order in {"-rating", "-reviews"}:
            field = "review_average" if order == "-rating" else "review_count"
            queryset = queryset.order_by(F(field).desc(nulls_last=True), "-created_at", "-pk")
        elif order == "-popularity":
            sold = completed_sales().filter(product_id=OuterRef("pk")).order_by().values("product_id")
            queryset = queryset.annotate(units_sold=Subquery(sold.annotate(units=Sum("quantity")).values("units"))).order_by(
                F("units_sold").desc(nulls_last=True), "-created_at", "-pk",
            )
        elif order == "-discount":
            rate = ExpressionWrapper((F("compare_at_price") - F("price")) / F("compare_at_price"), output_field=DecimalField())
            chosen = variants.filter(product_id=OuterRef("pk"), stock_qty__gt=0).order_by("price", "pk")
            chosen = chosen.annotate(rate=Case(
                When(compare_at_price__gt=F("price"), then=rate), default=None, output_field=DecimalField(),
            ))
            queryset = queryset.annotate(discount_rate=Subquery(chosen.values("rate")[:1])).order_by(
                F("discount_rate").desc(nulls_last=True), "-created_at", "-pk",
            )
        elif order:
            queryset = queryset.annotate(display_price=Subquery(
                variants.filter(product_id=OuterRef("pk")).order_by(
                    Case(When(stock_qty__gt=0, then=Value(0)), default=Value(1)), "price", "pk",
                ).values("price")[:1],
            )).order_by(
                F("display_price").desc(nulls_last=True) if order == "-price" else F("display_price").asc(nulls_last=True),
                "pk",
            )
        return queryset
