from rest_framework import generics, permissions

from store.models import Product
from store.serializers import ProductSerializer


class ProductListCreateView(generics.ListCreateAPIView):
    """
    Получение списка товаров и создание нового.
    """
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [permissions.AllowAny]


class ProductDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    Получение, изменение и удаление одного товара.
    """
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [permissions.AllowAny]
