# store/tests/test_orders_checkout.py

import pytest
from rest_framework.test import APIClient

from store.models import Order, OrderItem

from .factories import (
    CartFactory,
    CartItemFactory,
    ProductFactory,
    UserFactory,
)


@pytest.mark.django_db
def test_checkout_order_success():
    # Создаем пользователя с помощью factory_boy
    user = UserFactory()

    # Создаем продукт (внутри автоматически создается и категория)
    product = ProductFactory()

    # Создаем клиент и аутентифицируем его
    client = APIClient()
    client.force_authenticate(user=user)

    # Создаем корзину пользователя (по умолчанию is_active=True)
    cart = CartFactory(user=user)

    # Добавляем товар в корзину
    CartItemFactory(cart=cart, product=product, quantity=2)

    # Отправляем POST-запрос на оформление заказа
    response = client.post('/api/orders/checkout/')

    # Проверяем, что заказ успешно оформлен (HTTP 201 Created)
    assert response.status_code == 201

    # Проверяем, что в ответе указана правильная сумма заказа
    assert response.data['total_price'] == '200.00'

    # Проверяем, что заказ был создан в базе
    assert Order.objects.filter(user=user).exists()

    # Проверяем, что в заказе есть нужный товар
    assert OrderItem.objects.filter(
        order__user=user, product=product).count() == 1

    # Обновляем корзину из базы и проверяем, что она деактивирована
    cart.refresh_from_db()
    assert cart.is_active is False
