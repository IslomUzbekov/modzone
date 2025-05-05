from django.db import transaction
from store.models import Cart, Order, OrderItem


def create_order_from_cart(user):
    """
    Создаёт заказ из активной корзины пользователя.

    Args:
        user (User): пользователь

    Returns:
        Order: созданный заказ
    """
    cart = Cart.objects.filter(user=user, is_active=True).first()
    if not cart or not cart.items.exists():
        raise ValueError("Корзина пуста")

    with transaction.atomic():
        total_price = sum(
            item.product.price * item.quantity for item in cart.items.all()
            )
        order = Order.objects.create(user=user, total_price=total_price)

        for item in cart.items.all():
            OrderItem.objects.create(
                order=order,
                product=item.product,
                quantity=item.quantity,
                price=item.product.price  # снимок цены
            )

        cart.is_active = False
        cart.save()

    return order
