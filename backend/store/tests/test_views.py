import pytest
from rest_framework.test import APIClient

from store.models import Cart, CartItem, Order, OrderItem

from .factories import CategoryFactory, ProductFactory, UserFactory


@pytest.mark.django_db
def test_get_empty_cart():
    # Создаем пользователя с помощью фабрики
    user = UserFactory()

    client = APIClient()
    client.force_authenticate(user=user)

    response = client.get('/api/cart/')
    assert response.status_code == 200
    assert response.data['items'] == []


@pytest.mark.django_db
def test_add_to_cart():
    # Создаем категорию и продукт с помощью фабрик
    category = CategoryFactory()
    product = ProductFactory(category=category)

    # Создаем пользователя с помощью фабрики
    user = UserFactory()

    client = APIClient()
    client.force_authenticate(user=user)

    response = client.post('/api/cart/add/', {
        'product_id': product.id,
        'quantity': 2
    })

    assert response.status_code == 200
    assert response.data['message'] == 'Товар добавлен в корзину'
    assert 'item_id' in response.data
