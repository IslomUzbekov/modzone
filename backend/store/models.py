from decimal import Decimal

from django.contrib.auth.models import User
from django.db import models


class Category(models.Model):
    """
    Категория товара (например: Ботинки, Кроссовки и т.д.).
    """

    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(unique=True)

    def __str__(self) -> str:
        return self.name


class Product(models.Model):
    """
    Товар в магазине.
    """

    name = models.CharField(max_length=255)
    description = models.TextField()
    price = models.DecimalField(max_digits=10, decimal_places=2)
    image = models.ImageField(upload_to='products/', blank=True, null=True)
    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name='products'
    )
    stock = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return self.name

    def is_in_stock(self) -> bool:
        return self.stock > 0


class Cart(models.Model):
    """
    Корзина пользователя. Может содержать несколько товаров.
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    is_active = models.BooleanField(default=True)

    def __str__(self) -> str:
        return f'Cart #{self.id} - {self.user.username}'

    def get_total_price(self) -> Decimal:
        return Decimal(sum(
            item.get_total_price() for item in self.items.all()
            ))


class CartItem(models.Model):
    """
    Конкретная позиция товара в корзине.
    """

    cart = models.ForeignKey(
        Cart,
        on_delete=models.CASCADE,
        related_name='items'
    )
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(default=1)

    def __str__(self) -> str:
        return f"{self.quantity} × {self.product.name}"

    def get_total_price(self) -> Decimal:
        return self.product.price * self.quantity


class Order(models.Model):
    """
    Заказ, оформленный пользователем.
    """

    STATUS_CHOICES = [
        ('pending', 'Ожидает оплаты'),
        ('paid', 'Оплачен'),
        ('shipped', 'Отправлен'),
        ('cancelled', 'Отменён'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )
    total_price = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self) -> str:
        return f"Order #{self.id} - {self.status}"

    def update_total_price(self) -> None:
        total = sum(
            item.get_total_price() for item in self.items.all()
        )
        self.total_price = total
        self.save()


class OrderItem(models.Model):
    """
    Товар в составе заказа (фиксируется на момент покупки).
    """

    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name='items'
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        help_text=(
            "Продукт, добавленный в заказ. "
            "Может быть удалён из каталога позже."
            )
    )
    quantity = models.PositiveIntegerField()
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        help_text="Копия цены на момент оформления."
    )

    def __str__(self) -> str:
        product_name = (
            self.product.name if self.product else "Неизвестный товар"
        )
        return f"{self.quantity} × {product_name}"

    def get_total_price(self) -> Decimal:
        return self.price * self.quantity
