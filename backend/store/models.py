from decimal import Decimal

from django.contrib.auth.models import User
from django.db import models
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import connections, router, transaction
from django.db.models.functions import Lower, Trim


def normalize_color(value):
    """One comparison key for legacy variant text and image color tags."""
    return ' '.join(value.split()).casefold()


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(unique=True)
    parent = models.ForeignKey(
        'self', null=True, blank=True, on_delete=models.PROTECT,
        related_name='children',
    )

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=~models.Q(id=models.F('parent_id')),
                name='category_not_own_parent',
            ),
        ]

    def __str__(self):
        return self.name

    def clean(self):
        super().clean()
        visited = {self.pk} if self.pk else set()
        parent_id = self.parent_id
        while parent_id is not None:
            if parent_id in visited:
                raise ValidationError({'parent': 'Иерархия содержит цикл.'})
            visited.add(parent_id)
            parent_id = type(self).objects.filter(pk=parent_id).values_list(
                'parent_id', flat=True,
            ).first()

    def save(self, *args, **kwargs):
        # Serialize rare hierarchy edits, including simultaneous Admin moves.
        # QuerySet.update/bulk_update must not be used for reparenting.
        using = kwargs.get('using') or router.db_for_write(type(self), instance=self)
        with transaction.atomic(using=using):
            with connections[using].cursor() as cursor:
                cursor.execute('LOCK TABLE store_category IN SHARE ROW EXCLUSIVE MODE')
            self.full_clean()
            return super().save(*args, **kwargs)


class Product(models.Model):
    name = models.CharField(max_length=255)
    description = models.TextField()
    # Historical fields retained for existing sales models/data, not new pricing.
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    image = models.ImageField(upload_to='products/', blank=True, null=True)
    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, related_name='products',
    )
    stock = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    is_published = models.BooleanField(default=False, db_index=True)

    def __str__(self):
        return self.name

    def is_in_stock(self):
        return self.stock > 0


class ProductVariant(models.Model):
    product = models.ForeignKey(
        Product, on_delete=models.PROTECT, related_name='variants',
    )
    size = models.CharField(max_length=50, blank=True, default='')
    color = models.CharField(max_length=80, blank=True, default='')
    sku = models.CharField(max_length=100, unique=True)
    price = models.DecimalField(
        max_digits=10, decimal_places=2, validators=[MinValueValidator(0)],
        help_text='Цена в UZS',
    )
    stock_qty = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ('pk',)
        constraints = [
            models.UniqueConstraint(
                Lower(Trim('sku')), name='variant_sku_ci_unique',
            ),
            models.UniqueConstraint(
                models.F('product'), Lower(Trim('size')), Lower(Trim('color')),
                name='variant_combination_unique',
            ),
            models.CheckConstraint(
                check=models.Q(price__gte=0), name='variant_price_nonnegative',
            ),
            models.CheckConstraint(
                check=models.Q(stock_qty__gte=0),
                name='variant_stock_nonnegative',
            ),
            models.CheckConstraint(
                check=models.Q(sku__regex=r'\S'), name='variant_sku_not_blank',
            ),
        ]

    def clean(self):
        super().clean()
        self.sku = self.sku.strip().upper()
        self.size = self.size.strip()
        self.color = self.color.strip()
        if not self.sku:
            raise ValidationError({'sku': 'Укажите SKU.'})

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.sku


class ProductImage(models.Model):
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name='images',
    )
    image = models.ImageField(upload_to='products/')
    alt = models.CharField(max_length=255, blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    color = models.CharField(max_length=80, blank=True, default='')

    class Meta:
        ordering = ('sort_order', 'pk')

    def clean(self):
        super().clean()
        if not isinstance(self.color, str):
            raise ValidationError({'color': 'Цвет должен быть строкой.'})
        self.color = normalize_color(self.color)
        if self.color:
            colors = ProductVariant.objects.filter(
                product_id=self.product_id,
            ).values_list('color', flat=True)
            if self.color not in {normalize_color(value) for value in colors}:
                raise ValidationError({
                    'color': 'Выберите цвет сохранённого варианта этого товара.',
                })
        if len(self.color) > 80:
            raise ValidationError({'color': 'Цвет не должен превышать 80 символов.'})

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.alt or f'Фото #{self.pk}'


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
