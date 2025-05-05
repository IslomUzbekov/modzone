# from django.contrib.auth.models import User
from rest_framework import serializers

from .models import Cart, CartItem, Category, Order, OrderItem, Product


class CategorySerializer(serializers.ModelSerializer):
    """
    Сериализатор для модели Category.

    Args:
        name (str): Название категории.
        slug (str): Уникальный URL-идентификатор.

    Returns:
        JSON: Объект категории.
    """
    class Meta:
        model = Category
        fields = ['id', 'name', 'slug']


class ProductSerializer(serializers.ModelSerializer):
    """
    Сериализатор для модели Product.

    Args:
        name (str): Название товара.
        description (str): Описание.
        price (Decimal): Цена.
        image (str): Путь к изображению.
        category (Category): Категория товара.
        stock (int): Кол-во на складе.
        created_at (datetime): Дата добавления.

    Returns:
        JSON: Объект товара.
    """
    class Meta:
        model = Product
        fields = [
            'id', 'name', 'description', 'price',
            'image', 'category', 'stock', 'created_at'
        ]


class CartItemSerializer(serializers.ModelSerializer):
    """
    Сериализатор для CartItem.

    Args:
        product (Product): Продукт.
        quantity (int): Кол-во.

    Returns:
        JSON: Объект товара в корзине.
    """
    product = ProductSerializer(read_only=True)

    class Meta:
        model = CartItem
        fields = ['id', 'product', 'quantity']


class CartSerializer(serializers.ModelSerializer):
    """
    Сериализатор для Cart.

    Args:
        user (User): Пользователь.
        items (List[CartItem]): Товары в корзине.
        created_at (datetime): Дата создания.
        is_active (bool): Активна ли корзина.

    Returns:
        JSON: Объект корзины.
    """
    items = CartItemSerializer(many=True, read_only=True)

    class Meta:
        model = Cart
        fields = ['id', 'user', 'items', 'created_at', 'is_active']


class OrderItemSerializer(serializers.ModelSerializer):
    """
    Сериализатор для OrderItem.

    Args:
        product (Product): Продукт (может быть null).
        quantity (int): Кол-во.
        price (Decimal): Цена на момент покупки.

    Returns:
        JSON: Объект товара в заказе.
    """
    product = ProductSerializer(read_only=True)

    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'quantity', 'price']


class OrderSerializer(serializers.ModelSerializer):
    """
    Сериализатор для Order.

    Args:
        user (User): Пользователь.
        items (List[OrderItem]): Список товаров.
        created_at (datetime): Дата создания.
        status (str): Статус заказа.
        total_price (Decimal): Общая сумма.

    Returns:
        JSON: Объект заказа.
    """
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = [
            'id', 'user', 'items', 'created_at',
            'status', 'total_price'
        ]
