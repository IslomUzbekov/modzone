from django.conf import settings
from django.core.files.storage import default_storage
from django.db.models import Exists, Max, OuterRef, Prefetch, Q, Subquery, Sum
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from store.audiences import Audience
from store.models import (
    Category, Product, ProductImage, Promotion, StorefrontBrand, StorefrontCollection,
    normalize_color, promotion_target,
)
from store.services.checkout import delivery_offer, store_settings
from store.services.store_identity import public_store_id
from store.serializers import CategorySerializer, ProductCardSerializer, get_catalog_language
from store.views.catalog import audience_scope, completed_sales, product_cards, public_facet_values, public_variants

PREVIEW = 4


def _public_image(request, image):
    return request.build_absolute_uri(image.url) if image else None


def _navigation_image(request, name):
    return request.build_absolute_uri(default_storage.url(name)) if name else None


def _product_photos(products):
    return ProductImage.objects.filter(product__in=products).exclude(image="").order_by("sort_order", "pk")


def _category_photos(products, parents):
    cover = _product_photos(products).filter(product__category_id=OuterRef("category_id")).values("image")[:1]
    rows = products.exclude(category_id=None).order_by("category_id").values("category_id").distinct()
    photos = {}
    for category_id, image in rows.annotate(cover=Subquery(cover)).values_list("category_id", "cover"):
        visited = set()
        while category_id is not None and category_id not in visited:
            visited.add(category_id)
            if not photos.get(category_id):
                photos[category_id] = image
            category_id = parents.get(category_id)
    return photos


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def catalog_options(request):
    language = get_catalog_language({"request": request})
    selected = request.query_params.get("audience")
    brand = StorefrontBrand.objects.filter(pk=1).first()
    public = Product.objects.filter(is_published=True)
    products = audience_scope(public, selected)
    categories = list(Category.objects.order_by("pk"))
    parents = {category.pk: category.parent_id for category in categories}
    photos = _category_photos(products, parents)
    categories = [category for category in categories if category.pk in photos]
    audiences = {}
    for value in (brand.audiences if brand else []):
        items = audience_scope(public, value)
        if items.exists():
            cover = _product_photos(items).values_list("image", flat=True).first()
            audiences[value] = _navigation_image(request, cover)

    colors = {}
    for name in public_facet_values("color"):
        key = normalize_color(name)
        if key:
            colors.setdefault(key, " ".join(name.split()))
    sizes = {}
    for name in public_facet_values("size"):
        if name.strip():
            sizes.setdefault(name.strip().casefold(), name.strip())
    return Response({
        "categories": [
            {**item, "image": _navigation_image(request, photos[item["id"]])}
            for item in CategorySerializer(categories, many=True, context={"request": request}).data
        ],
        "direct_categories": list(products.order_by().values_list("category_id", flat=True).distinct()),
        "audiences": audiences,
        "price_max": public_variants().filter(product__in=products).aggregate(highest=Max("price"))["highest"],
        "colors": [{"value": key, "label": label} for key, label in colors.items()],
        "sizes": list(sizes.values()),
        "popularity": completed_sales().exists(),
        "collections": [{"id": collection.pk, "title": collection.get_localized_name(language)}
                        for collection in StorefrontCollection.objects.filter(is_published=True)],
    })


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def storefront(request):
    context = {"request": request}
    language = get_catalog_language(context)
    brand = StorefrontBrand.objects.filter(pk=1).first() or StorefrontBrand()
    checkout = store_settings()
    now = timezone.now()
    promotions = list(Promotion.objects.filter(is_published=True).filter(
        Q(starts_at__isnull=True) | Q(starts_at__lte=now),
        Q(ends_at__isnull=True) | Q(ends_at__gt=now),
    )[:6])
    targets = [promotion_target(item.link) for item in promotions]
    valid_ids = {
        "collection": set(StorefrontCollection.objects.filter(
            is_published=True,
            pk__in=[target[1] for target in targets if target and target[0] == "collection"],
        ).values_list("pk", flat=True)),
        "product": set(Product.objects.filter(
            is_published=True,
            pk__in=[target[1] for target in targets if target and target[0] == "product"],
        ).values_list("pk", flat=True)),
        "category": set(Category.objects.filter(
            pk__in=[target[1] for target in targets if target and target[0] == "category"],
        ).values_list("pk", flat=True)),
    }

    def promo_link(item, target):
        if target and (target[0] == "catalog" or target[1] in valid_ids[target[0]]):
            return item.link
        return ""

    available = public_variants().filter(stock_qty__gt=0)
    public = Product.objects.filter(is_published=True).filter(Exists(available.filter(product_id=OuterRef("pk"))))

    def serialize(products):
        return ProductCardSerializer(products, many=True, context=context).data

    def preview(products, variants=available):
        return serialize(product_cards(products[:PREVIEW], variants))

    category_cards = []
    if brand.show_categories:
        category_photo = ProductImage.objects.filter(
            product__is_published=True, product__category_id=OuterRef("pk"),
        ).filter(Exists(available.filter(product_id=OuterRef("product_id"))),
        ).order_by("sort_order", "pk").values("image")[:1]
        # The category must have at least one available product.
        categories = Category.objects.filter(Exists(public.filter(category_id=OuterRef("pk")))).annotate(
            thumb=Subquery(category_photo),
        ).order_by("pk")[:8]
        category_cards = [{
            "id": category.pk, "name": category.get_localized_name(language), "slug": category.slug,
            "image": request.build_absolute_uri(default_storage.url(category.thumb)) if category.thumb else None,
        } for category in categories]

    collections = StorefrontCollection.objects.filter(is_published=True, show_home=True).prefetch_related(
        Prefetch("products", queryset=product_cards(public.order_by("-created_at", "-pk"), available)[:PREVIEW],
                 to_attr="visible_products"),
    )[:8]
    sections = []
    if brand.show_new:
        sections.append({"kind": "new", "products": preview(public.order_by("-created_at", "-pk"))})
    if brand.show_best:
        # Only completed variant-based orders qualify. Counts are never exposed.
        sold = completed_sales().filter(product_id=OuterRef("pk")).order_by().values("product_id").annotate(units=Sum("quantity")).values("units")
        ranked = public.annotate(units_sold=Subquery(sold)).filter(units_sold__gt=0).order_by("-units_sold", "pk")
        sections.append({"kind": "best", "products": preview(ranked)})
    if brand.show_deals:
        discounted = available.filter(compare_at_price__isnull=False)
        deals = public.filter(Exists(discounted.filter(product_id=OuterRef("pk")))).order_by("-created_at", "-pk")
        sections.append({"kind": "deals", "products": preview(deals, discounted)})

    return Response({
        "brand": {
            "name": brand.name, "logo": _public_image(request, brand.logo), "primary": brand.primary,
            "accent": brand.accent, "theme_id": brand.theme_id, "tagline": (brand.tagline_uz or brand.tagline) if language == "uz"
            else (brand.tagline or brand.tagline_uz),
        },
        "audiences": [value for value in Audience.values if value in brand.audiences],
        "benefits": {
            "pickup": checkout.pickup_enabled and bool(checkout.pickup_details.strip()),
            "delivery": delivery_offer(checkout) is not None,
        },
        "contacts": {
            "phone": brand.contact_phone, "address": brand.contact_address, "telegram": brand.contact_telegram,
            "hours": brand.contact_hours, "terms": brand.contact_terms,
        },
        "categories": category_cards,
        "promotions": [{
            "id": item.pk, "title": item.get_localized_name(language),
            "subtitle": item._localized("subtitle", language),
            "image": _public_image(request, item.image), "link": promo_link(item, target),
        } for item, target in zip(promotions, targets) if item.image],
        "collections": [{
            "id": item.pk, "title": item.get_localized_name(language), "kind": item.kind,
            "products": serialize(item.visible_products),
        } for item in collections if item.visible_products],
        "sections": [section for section in sections if section["products"]],
    })


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def store_identity(request):
    configured = StorefrontBrand.objects.values_list("audiences", flat=True).filter(pk=1).first()
    return Response({
        "id": public_store_id(),
        "languages": [code for code, _ in settings.LANGUAGES],
        "directions": [direction for direction in configured or [] if direction in Audience.values],
    })
