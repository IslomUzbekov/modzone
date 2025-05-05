from rest_framework import filters, permissions, viewsets

from store.models import Category, Order, Product
from store.serializers import (
    CategorySerializer,
    OrderSerializer,
    ProductSerializer,
)


class IsAdminUser(permissions.BasePermission):
    """
    Разрешение только для администраторов.
    """

    def has_permission(self, request, view):
        return request.user and request.user.is_staff


class AdminOrderViewSet(viewsets.ModelViewSet):
    """
    ViewSet для управления заказами администратором.

    Только для чтения и обновления статуса заказа.
    """
    queryset = Order.objects.all().order_by('-created_at')
    serializer_class = OrderSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        """
        Опционально фильтрует по статусу, если передан параметр ?status=
        """
        queryset = super().get_queryset()
        status = self.request.query_params.get('status')
        if status:
            queryset = queryset.filter(status=status)
        return queryset


class AdminCategoryViewSet(viewsets.ModelViewSet):
    """
    CRUD-доступ к категориям для администратора.
    """
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [permissions.IsAdminUser]

    def get_queryset(self):
        """
        Опционально фильтрует по статусу, если передан параметр ?status=
        """
        queryset = super().get_queryset()
        status = self.request.query_params.get('status')
        if status:
            queryset = queryset.filter(status=status)
        return queryset


class AdminProductViewSet(viewsets.ModelViewSet):
    """
    CRUD-доступ к продуктам для администратора.
    """
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [permissions.IsAdminUser]

    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering_fields = ['price', 'created_at']

    def get_queryset(self):
        """
        Опционально фильтрует по статусу, если передан параметр ?status=
        """
        queryset = super().get_queryset()
        status = self.request.query_params.get('status')
        if status:
            queryset = queryset.filter(status=status)
        return queryset
