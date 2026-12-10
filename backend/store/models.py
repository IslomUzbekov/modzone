from decimal import Decimal
from uuid import uuid4

from django.conf import settings
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import IntegrityError, connections, models, router, transaction
from django.db.models.functions import Lower, Trim
from django.utils.translation import gettext_lazy as _


def normalize_color(value):
    """One comparison key for legacy variant text and image color tags."""
    return " ".join(value.split()).casefold()


def normalize_language(language=None):
    def supported(value):
        if not isinstance(value, str):
            return None
        code = value.strip().lower().replace("_", "-").split("-")[0]
        return code if code in ("ru", "uz") else None

    default = supported(getattr(settings, "STORE_DEFAULT_LANGUAGE", "uz"))
    return supported(language) or default or "uz"


class LocalizedContentMixin:
    # Legacy storage is the RU slot by convention, not language detection.
    @property
    def name_ru(self):
        return self.name

    @name_ru.setter
    def name_ru(self, value):
        self.name = value

    def _localized(self, field, language):
        ru = getattr(self, field, "")
        uz = getattr(self, field + "_uz", "")
        values = (uz, ru) if normalize_language(language) == "uz" else (ru, uz)
        return next((v for v in values if isinstance(v, str) and v.strip()), "")

    def get_localized_name(self, language=None):
        return self._localized("name", language)

    def clean(self):
        super().clean()
        if not self.get_localized_name():
            # Non-field error also works in legacy Admin forms without name_uz.
            raise ValidationError("Укажите название хотя бы на одном языке.")


class Category(LocalizedContentMixin, models.Model):
    name = models.CharField(
        verbose_name=_("Name (RU)"), max_length=100, blank=True, default=""
    )
    name_uz = models.CharField(
        verbose_name=_("Name (UZ)"), max_length=100, blank=True, default=""
    )
    slug = models.SlugField(verbose_name=_("Slug"), unique=True)
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="children",
        verbose_name=_("Parent category"),
    )

    class Meta:
        verbose_name = _("Category")
        verbose_name_plural = _("Categories")
        constraints = [
            models.UniqueConstraint(
                fields=["name"],
                condition=~models.Q(name=""),
                name="category_nonempty_legacy_name_unique",
            ),
            models.CheckConstraint(
                check=~models.Q(id=models.F("parent_id")),
                name="category_not_own_parent",
            ),
        ]

    def __str__(self):
        return self.get_localized_name("ru")

    def clean(self):
        super().clean()
        visited = {self.pk} if self.pk else set()
        parent_id = self.parent_id
        while parent_id is not None:
            if parent_id in visited:
                raise ValidationError({"parent": "Иерархия содержит цикл."})
            visited.add(parent_id)
            parent_id = (
                type(self)
                .objects.filter(pk=parent_id)
                .values_list(
                    "parent_id",
                    flat=True,
                )
                .first()
            )

    def save(self, *args, **kwargs):
        # Serialize rare hierarchy edits, including simultaneous Admin moves.
        # QuerySet.update/bulk_update must not be used for reparenting.
        using = kwargs.get("using") or router.db_for_write(type(self), instance=self)
        with transaction.atomic(using=using):
            with connections[using].cursor() as cursor:
                cursor.execute("LOCK TABLE store_category IN SHARE ROW EXCLUSIVE MODE")
            self.full_clean()
            return super().save(*args, **kwargs)


class Product(LocalizedContentMixin, models.Model):
    name = models.CharField(
        verbose_name=_("Name (RU)"), max_length=255, blank=True, default=""
    )
    name_uz = models.CharField(
        verbose_name=_("Name (UZ)"), max_length=255, blank=True, default=""
    )
    description = models.TextField(
        verbose_name=_("Description (RU)"), blank=True, default=""
    )
    description_uz = models.TextField(
        verbose_name=_("Description (UZ)"), blank=True, default=""
    )
    # Historical fields retained for existing sales models/data, not new pricing.
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    image = models.ImageField(upload_to="products/", blank=True, null=True)
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="products",
        verbose_name=_("Category"),
    )
    stock = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    is_published = models.BooleanField(
        verbose_name=_("Is published"), default=False, db_index=True
    )

    class Meta:
        verbose_name = _("Product")
        verbose_name_plural = _("Products")

    def __str__(self):
        return self.get_localized_name("ru")

    @property
    def description_ru(self):
        return self.description

    @description_ru.setter
    def description_ru(self, value):
        self.description = value

    def get_localized_description(self, language=None):
        return self._localized("description", language)

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    def is_in_stock(self):
        return self.stock > 0


def generate_unique_sku():
    for _ in range(5):
        sku = f"MZ-{uuid4().hex[:12].upper()}"

        if not ProductVariant.objects.filter(
            sku__iexact=sku,
        ).exists():
            return sku

    raise ValidationError({"sku": "Не удалось создать уникальный SKU."})


class ProductVariant(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="variants",
    )
    size = models.CharField(
        verbose_name=_("Size"), max_length=50, blank=True, default=""
    )
    color = models.CharField(
        verbose_name=_("Color"), max_length=80, blank=True, default=""
    )
    sku = models.CharField(
        verbose_name=_("SKU"), max_length=100, unique=True, blank=True
    )
    price = models.DecimalField(
        verbose_name=_("Price"),
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
        help_text=_("Price in UZS"),
    )
    stock_qty = models.PositiveIntegerField(verbose_name=_("Stock quantity"), default=0)
    is_active = models.BooleanField(verbose_name=_("Is active"), default=True)

    class Meta:
        verbose_name = _("Product variant")
        verbose_name_plural = _("Product variants")
        ordering = ("pk",)
        constraints = [
            models.UniqueConstraint(
                Lower(Trim("sku")),
                name="variant_sku_ci_unique",
            ),
            models.UniqueConstraint(
                models.F("product"),
                Lower(Trim("size")),
                Lower(Trim("color")),
                name="variant_combination_unique",
            ),
            models.CheckConstraint(
                check=models.Q(price__gte=0),
                name="variant_price_nonnegative",
            ),
            models.CheckConstraint(
                check=models.Q(stock_qty__gte=0),
                name="variant_stock_nonnegative",
            ),
            models.CheckConstraint(
                check=models.Q(sku__regex=r"\S"),
                name="variant_sku_not_blank",
            ),
        ]

    def clean(self):
        super().clean()

        self.sku = (self.sku or "").strip().upper()
        self.size = self.size.strip()
        self.color = self.color.strip()

        if not self.sku:
            self.sku = generate_unique_sku()
            self._auto_generated_sku = True

    def save(self, *args, **kwargs):
        for attempt in range(5):
            try:
                with transaction.atomic():
                    self.full_clean()
                    return super().save(*args, **kwargs)

            except (ValidationError, IntegrityError):
                auto_generated = getattr(
                    self,
                    "_auto_generated_sku",
                    False,
                )
                sku_conflict = (
                    ProductVariant.objects.filter(
                        sku__iexact=self.sku,
                    )
                    .exclude(pk=self.pk)
                    .exists()
                )

                if not auto_generated or not sku_conflict or attempt == 4:
                    raise

                self.sku = generate_unique_sku()

    def __str__(self):
        return self.sku


class ProductImage(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="images",
    )
    image = models.ImageField(verbose_name=_("Image"), upload_to="products/")
    alt = models.CharField(verbose_name=_("Alt"), max_length=255, blank=True)
    sort_order = models.PositiveIntegerField(verbose_name=_("Sort order"), default=0)
    color = models.CharField(
        verbose_name=_("Color"), max_length=80, blank=True, default=""
    )

    class Meta:
        verbose_name = _("Product image")
        verbose_name_plural = _("Product images")
        ordering = ("sort_order", "pk")

    def clean(self):
        super().clean()

        if not isinstance(self.color, str):
            raise ValidationError(
                {
                    "color": "Цвет должен быть строкой.",
                }
            )

        self.color = normalize_color(self.color)

        if len(self.color) > 80:
            raise ValidationError(
                {
                    "color": "Цвет не должен превышать 80 символов.",
                }
            )

        if self.color and self.product_id is not None:
            colors = ProductVariant.objects.filter(
                product_id=self.product_id,
            ).values_list("color", flat=True)

            valid_colors = {normalize_color(value) for value in colors}

            if self.color not in valid_colors:
                raise ValidationError(
                    {
                        "color": "Выберите цвет сохранённого варианта этого товара.",
                    }
                )

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.alt or f"Фото #{self.pk}"


class Cart(models.Model):
    """
    Корзина пользователя. Может содержать несколько товаров.
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    is_active = models.BooleanField(default=True)

    def __str__(self) -> str:
        return f"Cart #{self.id} - {self.user.username}"

    def get_total_price(self) -> Decimal:
        return Decimal(sum(item.get_total_price() for item in self.items.all()))


class CartItem(models.Model):
    """
    Конкретная позиция товара в корзине.
    """

    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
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
        ("pending", "Ожидает оплаты"),
        ("paid", "Оплачен"),
        ("shipped", "Отправлен"),
        ("cancelled", "Отменён"),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    total_price = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self) -> str:
        return f"Order #{self.id} - {self.status}"

    def update_total_price(self) -> None:
        total = sum(item.get_total_price() for item in self.items.all())
        self.total_price = total
        self.save()


class OrderItem(models.Model):
    """
    Товар в составе заказа (фиксируется на момент покупки).
    """

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        help_text=(
            "Продукт, добавленный в заказ. " "Может быть удалён из каталога позже."
        ),
    )
    quantity = models.PositiveIntegerField()
    price = models.DecimalField(
        max_digits=10, decimal_places=2, help_text="Копия цены на момент оформления."
    )

    def __str__(self) -> str:
        product_name = self.product.name if self.product else "Неизвестный товар"
        return f"{self.quantity} × {product_name}"

    def get_total_price(self) -> Decimal:
        return self.price * self.quantity
