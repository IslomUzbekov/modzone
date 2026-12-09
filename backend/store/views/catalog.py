from django.db.models import Prefetch
from rest_framework import serializers
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.viewsets import ReadOnlyModelViewSet

from store.models import Category, Product, ProductVariant
from store.serializers import CategorySerializer, ProductSerializer


class CatalogPagination(PageNumberPagination):
    page_size = 20


class CategoryViewSet(ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    pagination_class = CatalogPagination
    queryset = Category.objects.order_by('pk')
    serializer_class = CategorySerializer


class ProductViewSet(ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    pagination_class = CatalogPagination
    serializer_class = ProductSerializer
    filter_backends = [SearchFilter]
    search_fields = ['name', 'name_uz']
    queryset = Product.objects.filter(is_published=True).prefetch_related(
        Prefetch('variants', queryset=ProductVariant.objects.filter(
            is_active=True,
        ), to_attr='public_variants'),
        'images',
    ).order_by('pk')

    def get_queryset(self):
        queryset = super().get_queryset()
        category = self.request.query_params.get('category')
        if category is not None:
            try:
                category_id = int(category)
                if not 0 < category_id <= 9223372036854775807:
                    raise ValueError
            except ValueError:
                raise serializers.ValidationError({
                    'category': 'Ожидается положительный ID категории.',
                })
            queryset = queryset.filter(category_id=category_id)
        return queryset
