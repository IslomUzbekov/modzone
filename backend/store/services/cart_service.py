# services/cart_service.py

from django.shortcuts import get_object_or_404
from store.models import Cart, CartItem, Product


def get_or_create_cart(user):
    """
    Получает активную корзину пользователя или создаёт новую.

    Args:
        user (User): пользователь

    Returns:
        Cart: активная корзина пользователя
    """
    cart, created = Cart.objects.get_or_create(user=user, is_active=True)
    return cart


def add_product_to_cart(user, product_id, quantity=1):
    """
    Добавляет товар в корзину или увеличивает количество, если уже есть.

    Args:
        user (User): пользователь
        product_id (int): ID товара
        quantity (int): количество

    Returns:
        CartItem: объект товара в корзине
    """
    cart = get_or_create_cart(user)
    product = get_object_or_404(Product, id=product_id)
    item, created = CartItem.objects.get_or_create(cart=cart, product=product)
    if not created:
        item.quantity += quantity
    else:
        item.quantity = quantity
    item.save()
    return item


def remove_product_from_cart(user, product_id):
    """
    Удаляет товар из корзины.

    Args:
        user (User): пользователь
        product_id (int): ID товара
    """
    cart = get_or_create_cart(user)
    CartItem.objects.filter(cart=cart, product_id=product_id).delete()


def update_product_quantity_in_cart(user, product_id, quantity):
    """
    Обновляет количество товара в корзине.

    Args:
        user (User): пользователь
        product_id (int): ID товара
        quantity (int): новое количество

    Returns:
        CartItem: обновлённый товар в корзине
    """
    cart = get_or_create_cart(user)
    item = get_object_or_404(CartItem, cart=cart, product_id=product_id)
    item.quantity = quantity
    item.save()
    return item


def clear_cart(user):
    """
    Очищает корзину пользователя.

    Args:
        user (User): пользователь

    Returns:
        int: количество удалённых товаров
    """
    cart = get_or_create_cart(user)
    count, _ = cart.items.all().delete()
    return count
