from django.shortcuts import get_object_or_404
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from store.models import Favorite, Product
from store.serializers import ProductCardSerializer
from store.views.catalog import product_cards, public_variants


@api_view(["GET"])
@authentication_classes([SessionAuthentication])
@permission_classes([IsAuthenticated])
def favorites(request):
    products = Product.objects.filter(favorite__user=request.user, is_published=True).order_by("-favorite__created_at")
    return Response(ProductCardSerializer(product_cards(products, public_variants()), many=True, context={"request": request}).data)


@api_view(["PUT", "DELETE"])
@authentication_classes([SessionAuthentication])
@permission_classes([IsAuthenticated])
def favorite(request, product_id):
    own = Favorite.objects.filter(user=request.user, product_id=product_id)
    if request.method == "DELETE":
        own.delete()
        return Response({"saved": False})
    get_object_or_404(Product, pk=product_id, is_published=True)
    Favorite.objects.get_or_create(user=request.user, product_id=product_id)
    return Response({"saved": True})
