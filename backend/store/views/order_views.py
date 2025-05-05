from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from store.models import Order
from store.serializers import OrderSerializer
from store.services.order_service import create_order_from_cart


class OrderListCreateView(generics.ListCreateAPIView):
    """
    Список и создание заказов текущего пользователя.
    """
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Order.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class OrderDetailView(generics.RetrieveAPIView):
    """
    Получение деталей одного заказа.
    """
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Order.objects.filter(user=self.request.user)


class CreateOrderView(APIView):
    """
    Оформление нового заказа из текущей корзины.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        try:
            order = create_order_from_cart(request.user)
        except ValueError as e:
            return Response(
                {"error": str(e)}, status=status.HTTP_400_BAD_REQUEST
                )

        return Response(
            OrderSerializer(order).data, status=status.HTTP_201_CREATED
            )
