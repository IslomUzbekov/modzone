from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
from uuid import uuid4

from PIL import Image, ImageOps
from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils.cache import add_never_cache_headers
from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from store.models import Order, OrderItem, Product, ProductReview, ReviewPhoto
from store.serializers import get_catalog_language

MAX_FILE = 5 * 1024 * 1024
MAX_SIDE = 2400


class ReviewInput(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    text = serializers.CharField(max_length=2000, allow_blank=True, default="")


class ReviewPage(PageNumberPagination):
    page_size = 10


def photo_data(photo):
    return {"id": photo.pk, "url": reverse("store:review-photo", args=(photo.pk,))}


def review_data(review, request, *, own=False):
    language = get_catalog_language({"request": request})
    names = review.customer.first_name.strip().split()
    author = names[0][:32] if names and names[0].isalpha() else ("Покупатель" if language == "ru" else "Xaridor")
    purchase = review.purchase
    data = {
        "id": review.pk, "author": author, "rating": review.rating, "text": review.text,
        "created_at": review.created_at, "verified": purchase is not None,
        "size": purchase.size if purchase else "", "color": purchase.color if purchase else "",
        "photos": [photo_data(photo) for photo in review.photos.all()],
        "seller_response": review.seller_response if review.status == ProductReview.Status.PUBLISHED else "",
    }
    if own:
        data["status"] = review.status
    return data


def private(data=None, *, status=200):
    response = Response(data, status=status)
    add_never_cache_headers(response)
    return response


def completed_purchase(product, customer):
    return OrderItem.objects.filter(
        product=product, order__user=customer, order__status=Order.Status.DELIVERED, quantity__gt=0,
    ).order_by("-order_id", "-pk").first()


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def review_list(request, product_id):
    product = get_object_or_404(Product, pk=product_id, is_published=True)
    published = ProductReview.objects.filter(product=product, status=ProductReview.Status.PUBLISHED)
    distribution = dict.fromkeys(range(1, 6), 0)
    distribution.update(published.order_by().values("rating").annotate(total=Count("pk")).values_list("rating", "total"))
    count = sum(distribution.values())
    average = None if not count else float(
        (Decimal(sum(rating * total for rating, total in distribution.items())) / count).quantize(
            Decimal("0.1"), rounding=ROUND_HALF_UP,
        ),
    )
    paginator = ReviewPage()
    page = paginator.paginate_queryset(
        published.select_related("customer", "purchase").prefetch_related("photos").order_by("-created_at", "-pk"),
        request,
    )
    response = paginator.get_paginated_response([review_data(review, request) for review in page])
    response.data["stats"] = {"average": average, "count": count, "distribution": distribution}
    return response


@api_view(["GET", "PUT", "DELETE"])
@authentication_classes([SessionAuthentication])
@permission_classes([AllowAny])
def own_review(request, product_id):
    products = Product.objects.all() if request.method == "DELETE" else Product.objects.filter(is_published=True)
    product = get_object_or_404(products, pk=product_id)
    if not request.user.is_authenticated:
        if request.method == "GET":
            return private({"eligible": False, "reason": "sign_in", "review": None})
        return private({"code": "sign_in"}, status=403)
    own = ProductReview.objects.filter(product=product, customer=request.user)
    if request.method == "DELETE":
        review = get_object_or_404(own)
        review.delete()
        return private(status=204)
    purchase = completed_purchase(product, request.user)
    if request.method == "GET":
        review = own.select_related("purchase", "customer").prefetch_related("photos").first()
        return private({
            "eligible": purchase is not None, "reason": None if purchase else "completed_purchase_required",
            "review": review_data(review, request, own=True) if review else None,
        })
    if not purchase:
        return private({"code": "completed_purchase_required"}, status=403)
    fields = ReviewInput(data=request.data)
    fields.is_valid(raise_exception=True)
    with transaction.atomic():
        if not User.objects.select_for_update().only("is_active").get(pk=request.user.pk).is_active:
            return private({"code": "sign_in"}, status=403)
        review, created = own.select_for_update().get_or_create(
            product=product, customer=request.user, defaults={"purchase": purchase, **fields.validated_data},
        )
        if not created and (review.rating != fields.validated_data["rating"] or review.text != fields.validated_data["text"]):
            review.rating = fields.validated_data["rating"]
            review.text = fields.validated_data["text"]
            review.status = ProductReview.Status.PENDING
            review.save(update_fields=("rating", "text", "status", "updated_at"))
    return private(review_data(review, request, own=True))


def validated_image(upload):
    if not upload or upload.size > MAX_FILE:
        raise serializers.ValidationError({"image": "image_size"})
    try:
        with Image.open(upload) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"} or getattr(image, "is_animated", False):
                raise ValueError("format")
            if min(image.size) < 1 or max(image.size) > MAX_SIDE:
                raise ValueError("dimensions")
            clean = ImageOps.exif_transpose(image).convert("RGB")
            result = BytesIO()
            clean.save(result, "JPEG", quality=85)
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise serializers.ValidationError({"image": "unsupported_image"}) from None
    return ContentFile(result.getvalue(), name=f"{uuid4().hex}.jpg")


@api_view(["PUT", "DELETE"])
@authentication_classes([SessionAuthentication])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser])
def own_photo(request, product_id, photo_id=None):
    if (request.method == "DELETE") != (photo_id is not None):
        return private(status=405)
    with transaction.atomic():
        if not User.objects.select_for_update().only("is_active").get(pk=request.user.pk).is_active:
            return private({"code": "sign_in"}, status=403)
        review = get_object_or_404(
            ProductReview.objects.select_for_update(),
            product_id=product_id, customer=request.user,
        )
        if request.method == "DELETE":
            get_object_or_404(review.photos, pk=photo_id).delete()
            result = private(status=204)
        else:
            if not review.product.is_published or not completed_purchase(review.product, request.user):
                return private({"code": "completed_purchase_required"}, status=403)
            if review.photos.count() >= 3:
                return private({"code": "photo_limit"}, status=400)
            try:
                length = int(request.META.get("CONTENT_LENGTH") or 0)
            except ValueError:
                length = 0
            if not 0 < length <= MAX_FILE + 65536:
                return private({"code": "image_size"}, status=400)
            parts = request.FILES.getlist("image")
            if len(parts) != 1 or len(request.FILES) != 1:
                return private({"code": "image_size"}, status=400)
            photo = review.photos.create(image=validated_image(parts[0]))
            result = private(photo_data(photo), status=201)
        review.status = ProductReview.Status.PENDING
        review.save(update_fields=("status", "updated_at"))
    return result


@api_view(["GET"])
@authentication_classes([SessionAuthentication])
@permission_classes([AllowAny])
def review_photo(request, photo_id):
    photo = get_object_or_404(ReviewPhoto.objects.select_related("review__product"), pk=photo_id)
    review = photo.review
    is_public = review.status == ProductReview.Status.PUBLISHED and review.product.is_published
    has_access = request.user.pk == review.customer_id or request.user.has_perm("store.change_productreview")
    if not is_public and not has_access:
        raise Http404
    return read_review_photo(photo)


def read_review_photo(photo):
    try:
        source = photo.image.open("rb")
    except FileNotFoundError:
        raise Http404 from None
    response = FileResponse(source, content_type="image/jpeg")
    response["X-Content-Type-Options"] = "nosniff"
    add_never_cache_headers(response)
    return response
