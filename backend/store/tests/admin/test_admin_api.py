import pytest
from django.contrib.auth.models import User
from rest_framework.test import APIClient
from store.models import Category, Product


@pytest.fixture
def admin_user(db):
    user = User.objects.create_user(
        username='admin', password='adminpass', is_staff=True
        )
    return user


@pytest.fixture
def auth_admin_client(admin_user):
    client = APIClient()
    client.login(username='admin', password='adminpass')
    return client


@pytest.fixture
def test_category():
    return Category.objects.create(name='Кроссовки', slug='krossovki')


def test_create_product(auth_admin_client, test_category):
    response = auth_admin_client.post('/api/admin/products/', {
        'name': 'Nike Air Zoom',
        'description': 'Беговые кроссовки',
        'price': '9999.99',
        'stock': 10,
        'category': test_category.id,
    }, format='json')

    print(response.data)
    assert response.status_code == 201
    assert Product.objects.filter(name='Nike Air Zoom').exists()


def test_delete_product(auth_admin_client, test_category):
    product = Product.objects.create(
        name='Adidas Boost', description='Удобные кроссовки',
        price=8999.99, stock=5, category=test_category
    )

    response = auth_admin_client.delete(f'/api/admin/products/{product.id}/')
    assert response.status_code == 204
    assert not Product.objects.filter(id=product.id).exists()


@pytest.fixture
def admin_user(db):
    user = User.objects.create_user(
        username='admin', password='adminpass', is_staff=True
        )
    return user


@pytest.fixture
def auth_admin_client(admin_user):
    client = APIClient()
    client.login(username='admin', password='adminpass')
    return client


def test_create_category(auth_admin_client):
    response = auth_admin_client.post('/api/admin/categories/', {
        'name': 'Зимняя обувь',
        'slug': 'winter-shoes'
    }, format='json')

    print(response.data)
    assert response.status_code == 201
    assert Category.objects.filter(name='Зимняя обувь').exists()


def test_delete_category(auth_admin_client):
    category = Category.objects.create(name='Тест', slug='test')

    response = auth_admin_client.delete(f'/api/admin/categories/{category.id}/')
    assert response.status_code == 204
    assert not Category.objects.filter(id=category.id).exists()
