from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from store.serializers import CartSerializer
from store.services import cart_service


class CartView(APIView):
    """
    Получение текущей активной корзины.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        cart = cart_service.get_or_create_cart(request.user)
        serializer = CartSerializer(cart)
        return Response(serializer.data)


class AddToCartView(APIView):
    """
    Добавление товара в корзину.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        product_id = request.data.get('product_id')
        quantity = int(request.data.get('quantity', 1))

        if not product_id:
            return Response({'error': 'product_id обязателен'}, status=400)

        item = cart_service.add_product_to_cart(
            request.user, product_id, quantity
        )
        return Response({
            'message': 'Товар добавлен в корзину',
            'item_id': item.id  # type: ignore
        })


class RemoveFromCartView(APIView):
    """
    Удаление товара из корзины.
    """
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, product_id):
        cart_service.remove_product_from_cart(request.user, product_id)
        return Response({'message': 'Товар удалён из корзины'}, status=204)
