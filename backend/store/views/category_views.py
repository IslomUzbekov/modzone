from rest_framework import generics, permissions

from store.models import Category
from store.serializers import CategorySerializer


class CategoryListCreateView(generics.ListCreateAPIView):
    """
    Получение списка всех категорий и создание новой.

    GET — список, POST — добавить.
    """
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [permissions.AllowAny]


class CategoryDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    Получение, редактирование и удаление одной категории.

    GET/PUT/PATCH/DELETE по ID.
    """
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [permissions.AllowAny]
