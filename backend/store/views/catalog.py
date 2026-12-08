from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.viewsets import ReadOnlyModelViewSet

from store.models import Category, Product
from store.serializers import CategorySerializer, ProductSerializer


class CatalogPagination(PageNumberPagination):
    page_size = 20


class CategoryViewSet(ReadOnlyModelViewSet):
    # Temporary staff-only access until verified Telegram sessions exist.
    permission_classes = [AllowAny]
    pagination_class = CatalogPagination
    queryset = Category.objects.order_by("pk")
    serializer_class = CategorySerializer


class ProductViewSet(ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    pagination_class = CatalogPagination
    queryset = Product.objects.select_related("category").order_by("pk")
    serializer_class = ProductSerializer
