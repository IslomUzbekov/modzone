import re
from decimal import Decimal
from uuid import uuid4

from django.conf import settings
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import IntegrityError, connections, models, router, transaction
from django.db.models.functions import Lower, Trim
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from .audiences import Audience, validate_audiences
from .review_media import ReviewStorage
from .storefront_themes import StorefrontTheme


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
    audience = models.CharField(
        "Аудитория", max_length=8, choices=Audience.choices, blank=True, default="",
        help_text="Пустое значение означает, что товар подходит всем аудиториям.",
    )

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
    # Price is the selling price. The optional reference price is display-only.
    compare_at_price = models.DecimalField(
        "Прежняя цена", max_digits=10, decimal_places=2, null=True, blank=True,
    )
    stock_qty = models.PositiveIntegerField(verbose_name=_("Stock quantity"), default=0)
    is_active = models.BooleanField(verbose_name=_("Is active"), default=True)

    class Meta:
        verbose_name = _("Product variant")
        verbose_name_plural = _("Product variants")
        permissions = [
            ("change_variant_price", "Can change variant prices"),
            ("adjust_variant_stock", "Can adjust variant stock"),
        ]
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
                condition=models.Q(compare_at_price__isnull=True) | models.Q(compare_at_price__gt=models.F("price")),
                name="variant_compare_above_price",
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

        if self.compare_at_price is not None and self.price is not None and self.compare_at_price <= self.price:
            raise ValidationError({"compare_at_price": "Прежняя цена должна быть выше текущей."})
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
    class Status(models.TextChoices):
        CREATED = "created", "Создан"
        AWAITING = "awaiting", "Ожидает подтверждения"
        CONFIRMED = "confirmed", "Подтверждён"
        PREPARING = "preparing", "Готовится"
        DISPATCHED = "dispatched", "Передан в доставку"
        DELIVERED = "delivered", "Выполнен"
        CANCELLED = "cancelled", "Отменён"
        FAILED = "failed", "Доставка не удалась"
        REFUSED = "refused", "Отказ при доставке"

    class Payment(models.TextChoices):
        CASH = "cash", "При получении"
        TRANSFER = "transfer", "Ручной перевод"

    class PaymentStatus(models.TextChoices):
        UNPAID = "unpaid", "Не подтверждён"
        VERIFIED = "verified", "Подтверждён вручную"
        REFUND_PENDING = "refund_pending", "Возврат ожидается"
        REFUNDED = "refunded", "Возврат подтверждён"

    class Fulfillment(models.TextChoices):
        PICKUP = "pickup", "Самовывоз"
        DELIVERY = "delivery", "Доставка"

    STATUS_CHOICES = [("pending", "Ожидает оплаты"), ("paid", "Оплачен"),
                      ("shipped", "Отправлен"), *Status.choices]

    user = models.ForeignKey(User, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    total_price = models.DecimalField(max_digits=22, decimal_places=2, null=True)
    subtotal = models.DecimalField(max_digits=22, decimal_places=2, null=True)
    delivery_fee = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    customer_name = models.CharField(max_length=150, blank=True)
    phone = models.CharField(max_length=32, blank=True)
    fulfillment = models.CharField(max_length=12, choices=Fulfillment.choices, blank=True)
    address = models.CharField(max_length=500, blank=True)
    pickup_details = models.CharField(max_length=500, blank=True)
    delivery_terms = models.CharField(max_length=500, blank=True)
    comment = models.CharField(max_length=500, blank=True)
    payment_method = models.CharField(max_length=12, choices=Payment.choices, blank=True)
    payment_status = models.CharField(max_length=14, choices=PaymentStatus.choices, blank=True)
    transfer_instructions = models.CharField(max_length=500, blank=True)
    idempotency_key = models.UUIDField(null=True, editable=False)
    request_digest = models.CharField(max_length=64, blank=True, editable=False)
    stock_restored = models.BooleanField(default=False, editable=False)
    delivery_attempted = models.BooleanField(default=False)
    delivery_expense = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    delivery_note = models.CharField(max_length=500, blank=True)

    class Meta:
        permissions = [
            ("confirm_payment", "Can confirm incoming payments"),
            ("view_customer_contacts", "Can view customer contacts"),
            ("view_active_customer_contacts", "Can view contacts for active orders"),
            ("view_masked_customer_contacts", "Can view masked customer contacts"),
        ]
        constraints = [
            models.UniqueConstraint(fields=("user", "idempotency_key"), name="unique_order_request"),
            models.CheckConstraint(
                check=(
                    models.Q(idempotency_key__isnull=True)
                    | models.Q(subtotal__gte=0, delivery_fee__gte=0, total_price__gte=0, delivery_expense__gte=0)
                ),
                name="nonnegative_order_amounts",
            ),
        ]

    @property
    def number(self):
        return f"MZ-{self.pk}"

    def __str__(self):
        return f"{self.number} ({self.status})"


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
    variant = models.ForeignKey(
        ProductVariant, on_delete=models.PROTECT, null=True, related_name="order_items",
    )
    product_name = models.CharField(max_length=255, blank=True)
    color = models.CharField(max_length=80, blank=True)
    size = models.CharField(max_length=50, blank=True)
    line_subtotal = models.DecimalField(max_digits=22, decimal_places=2, null=True)
    quantity = models.PositiveIntegerField()
    price = models.DecimalField(
        max_digits=10, decimal_places=2, help_text="Копия цены на момент оформления."
    )

    def __str__(self) -> str:
        product_name = self.product_name or (self.product.name if self.product else "Неизвестный товар")
        return f"{self.quantity} × {product_name}"

    def get_total_price(self) -> Decimal:
        return self.price * self.quantity

class ProductReview(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "На модерации"
        PUBLISHED = "published", "Опубликован"
        REJECTED = "rejected", "Отклонён"

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="reviews")
    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    purchase = models.ForeignKey(OrderItem, on_delete=models.SET_NULL, null=True, editable=False)
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    text = models.TextField(max_length=2000, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    seller_response = models.TextField(max_length=2000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("product", "customer"), name="unique_product_customer_review"),
            models.CheckConstraint(condition=models.Q(rating__range=(1, 5)), name="review_rating_1_to_5"),
        ]
        indexes = [models.Index(fields=("product", "status"), name="product_review_status_idx")]


class ReviewPhoto(models.Model):
    review = models.ForeignKey(ProductReview, on_delete=models.CASCADE, related_name="photos")
    image = models.FileField(upload_to="photos/", storage=ReviewStorage(), max_length=80)


def delete_review_photo_file(sender, instance, **kwargs):
    if instance.image:
        storage, name = instance.image.storage, instance.image.name
        transaction.on_commit(lambda: storage.delete(name))


models.signals.post_delete.connect(delete_review_photo_file, sender=ReviewPhoto)


class TelegramProfile(models.Model):
    user = models.OneToOneField(
        User, on_delete=models.CASCADE, related_name="telegram_profile",
    )
    telegram_id = models.PositiveBigIntegerField(unique=True, null=True)
    welcome_completed = models.BooleanField(default=False)
    browser_subject = models.CharField(max_length=255, null=True, unique=True)
    can_message = models.BooleanField(default=False)
    notify_confirmation = models.BooleanField(default=False)
    notify_status = models.BooleanField(default=False)
    notify_delivery = models.BooleanField(default=False)
    notify_marketing = models.BooleanField(default=False)
    notification_language = models.CharField(max_length=2, choices=[("ru", "Русский"), ("uz", "O‘zbekcha")], default="uz")


class RoleChange(models.Model):
    actor = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    employee = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    previous_roles = models.JSONField(default=list)
    roles = models.JSONField(default=list)
    was_enabled = models.BooleanField()
    enabled = models.BooleanField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        permissions = [("assign_store_roles", "Can manage store employee roles")]


class CustomerAnonymization(models.Model):
    class Reason(models.TextChoices):
        CUSTOMER_REQUEST = "customer_request", "Запрос клиента"
        AUTHORIZED_CORRECTION = "authorized_correction", "Согласованное исправление"

    customer = models.OneToOneField(User, on_delete=models.PROTECT, related_name="anonymization")
    actor = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    reason = models.CharField(max_length=24, choices=Reason.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        permissions = [("anonymize_customer", "Can anonymize customers")]


class TelegramLoginProof(models.Model):
    digest = models.CharField(max_length=64, primary_key=True)
    expires_at = models.DateTimeField(db_index=True)


class StoreSettings(models.Model):
    class DeliveryMode(models.TextChoices):
        DISABLED = "disabled", "Выключена"
        FREE = "free", "Бесплатная в заявленной зоне"
        FIXED = "fixed", "Фиксированная цена в заявленной зоне"
        QUOTE = "quote", "Подтверждение продавцом"

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    pickup_enabled = models.BooleanField(default=False)
    pickup_details = models.CharField(max_length=500, blank=True)
    delivery_mode = models.CharField(max_length=12, choices=DeliveryMode.choices, default=DeliveryMode.DISABLED)
    coverage = models.CharField(max_length=500, blank=True)
    fixed_fee = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True,
                                    validators=[MinValueValidator(Decimal("0.01"))])
    transfer_enabled = models.BooleanField(default=False)
    transfer_instructions = models.CharField(max_length=500, blank=True)

    class Meta:
        verbose_name = "Настройки оформления"
        verbose_name_plural = "Настройки оформления"
        constraints = [models.CheckConstraint(check=models.Q(pk=1), name="single_store_settings")]

    def clean(self):
        errors = {}
        if self.pickup_enabled and not self.pickup_details.strip():
            errors["pickup_details"] = "Укажите адрес и условия самовывоза."
        if self.delivery_mode in {"free", "fixed"} and not self.coverage.strip():
            errors["coverage"] = "Укажите зону доставки."
        if self.delivery_mode == "fixed" and not self.fixed_fee:
            errors["fixed_fee"] = "Укажите фиксированную цену."
        if self.transfer_enabled and not self.transfer_instructions.strip():
            errors["transfer_instructions"] = "Укажите инструкции покупателю."
        if errors:
            raise ValidationError(errors)

class FinancialCase(models.Model):
    class Category(models.TextChoices):
        CANCELLED_PAID = "cancelled_paid", "Отменённый оплаченный заказ"
        LATE_TRANSFER = "late_transfer", "Перевод после отмены"
        MISSING_EVIDENCE = "missing_evidence", "Недостаточно подтверждений"
        UNCERTAIN_REFUND = "uncertain_refund", "Неясный результат возврата"
        MISMATCH = "mismatch", "Расхождение суммы или валюты"
        DUPLICATE_REFERENCE = "duplicate_reference", "Возможное дублирование операции"
        FAILED_OR_REFUSED = "failed_or_refused", "Неудачная доставка или отказ после оплаты"

    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="financial_cases")
    category = models.CharField(max_length=24, choices=Category.choices)
    amount = models.DecimalField(max_digits=22, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3, blank=True)
    evidence_reference = models.CharField(max_length=160, blank=True)
    responsible = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        permissions = [("view_financial_report", "Can view financial reports")]

    def __str__(self):
        return f"{self.order.number} / #{self.pk}"


class OrderEvent(models.Model):
    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="events")
    actor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    kind = models.CharField(max_length=24)
    previous_status = models.CharField(max_length=20, blank=True)
    status = models.CharField(max_length=20)
    amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    note = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    refund = models.ForeignKey("Refund", on_delete=models.PROTECT, null=True, related_name="events")
    operation_key = models.UUIDField(null=True, editable=False)
    operation_digest = models.CharField(max_length=64, blank=True, editable=False)
    financial_case = models.ForeignKey(FinancialCase, on_delete=models.PROTECT, null=True, related_name="events")
    financial_amount = models.DecimalField(max_digits=22, decimal_places=2, null=True)
    financial_currency = models.CharField(max_length=3, blank=True)
    financial_method = models.CharField(max_length=12, choices=Order.Payment.choices, blank=True)
    financial_reference = models.CharField(max_length=160, blank=True)
    previous_payment_status = models.CharField(max_length=14, blank=True)
    payment_status = models.CharField(max_length=14, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("operation_key",), name="unique_financial_operation_key"),
            models.UniqueConstraint(
                fields=("financial_method", "financial_reference"),
                condition=models.Q(kind__in=("verify_payment", "late_transfer_recorded"))
                & ~models.Q(financial_reference=""),
                name="unique_incoming_payment_reference",
            ),
        ]


class Refund(models.Model):
    class State(models.TextChoices):
        PENDING = "pending", "Ожидает возврата"
        UNCERTAIN = "uncertain", "Требует сверки"
        WITHDRAWN = "withdrawn", "Запрос отозван"
        CONFIRMED = "confirmed", "Возврат подтверждён"

    CURRENCY = "UZS"
    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="refunds")
    payment_event = models.ForeignKey(OrderEvent, on_delete=models.PROTECT, related_name="+")
    amount = models.DecimalField(max_digits=22, decimal_places=2)
    currency = models.CharField(max_length=3, default=CURRENCY)
    method = models.CharField(max_length=12, choices=Order.Payment.choices)
    reason = models.CharField(max_length=500)
    state = models.CharField(max_length=12, choices=State.choices, default=State.PENDING)
    requested_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    confirmed_by = models.ForeignKey(User, on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    idempotency_key = models.UUIDField(editable=False)
    external_reference = models.CharField(max_length=160, blank=True)

    class Meta:
        permissions = [
            ("request_refund", "Can request a refund"),
            ("confirm_refund", "Can confirm a refund"),
            ("reconcile_refund", "Can reconcile a refund"),
        ]
        constraints = [
            models.UniqueConstraint(fields=("order", "idempotency_key"), name="unique_refund_request_key"),
            models.UniqueConstraint(fields=("order",), condition=~models.Q(state="withdrawn"), name="one_live_full_refund"),
            models.UniqueConstraint(
                fields=("method", "external_reference"), condition=models.Q(state="confirmed"), name="unique_refund_reference",
            ),
            models.CheckConstraint(
                check=models.Q(amount__gt=0, currency="UZS", method__in=Order.Payment.values),
                name="valid_full_refund_amount",
            ),
            models.CheckConstraint(
                check=(
                    (models.Q(state="confirmed", confirmed_at__isnull=False, confirmed_by__isnull=False)
                     & ~models.Q(external_reference=""))
                    | models.Q(state__in=("pending", "uncertain", "withdrawn"), confirmed_at__isnull=True,
                               confirmed_by__isnull=True, external_reference="")
                ),
                name="consistent_refund_confirmation",
            ),
        ]

    def __str__(self):
        return f"{self.order.number} / #{self.pk}"


class OrderNotification(models.Model):
    class State(models.TextChoices):
        PENDING = "pending", "Ожидает отправки"
        SENDING = "sending", "Отправляется"
        SENT = "sent", "Отправлено"
        DISCARDED = "discarded", "Пропущено"
        FAILED = "failed", "Отклонено"
        UNCERTAIN = "uncertain", "Результат неизвестен"

    event = models.OneToOneField(OrderEvent, on_delete=models.PROTECT)
    recipient = models.ForeignKey(TelegramProfile, on_delete=models.PROTECT)
    preference = models.CharField(max_length=24)
    state = models.CharField(max_length=12, choices=State.choices, default=State.PENDING)
    available_at = models.DateTimeField(default=timezone.now)
    attempts = models.PositiveSmallIntegerField(default=0)

    class Meta:
        indexes = [models.Index(fields=("state", "available_at"), name="notification_queue_idx")]


class Favorite(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("user", "product"), name="unique_customer_favorite")]


class StoreIdentity(models.Model):
    public_id = models.UUIDField(unique=True, editable=False)
    provisioned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="store_identity_singleton")]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError("Store identity is immutable")
        return super().save(*args, **kwargs)


class StorefrontBrand(models.Model):
    audiences = models.JSONField("Аудитории магазина", default=list, blank=True, validators=[validate_audiences])
    contact_phone = models.CharField("Телефон", max_length=32, blank=True, validators=[
        RegexValidator(r"\A\+?[0-9][0-9 ()-]{5,30}\Z"),
    ])
    contact_address = models.CharField("Адрес", max_length=200, blank=True)
    contact_telegram = models.CharField("Telegram поддержки", max_length=32, blank=True, validators=[
        RegexValidator(r"\A[A-Za-z][A-Za-z0-9_]{4,31}\Z"),
    ])
    contact_hours = models.CharField("Часы работы", max_length=100, blank=True)
    contact_terms = models.CharField("Доставка и возврат", max_length=300, blank=True)

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    name = models.CharField("Название магазина", max_length=80, default="Modzone")
    logo = models.ImageField("Логотип", upload_to="storefront/branding/", blank=True)
    tagline = models.CharField("Подзаголовок RU", max_length=150, blank=True)
    tagline_uz = models.CharField("Подзаголовок UZ", max_length=150, blank=True)
    theme_id = models.CharField(
        "Тема витрины", max_length=16, choices=StorefrontTheme.choices, default=StorefrontTheme.ESSENTIAL,
    )
    primary = models.CharField(
        "Основной цвет", max_length=7, default="#24392e",
        validators=[RegexValidator(r"\A#[0-9A-Fa-f]{6}\Z")],
    )
    accent = models.CharField(
        "Акцент", max_length=7, default="#ded9c8",
        validators=[RegexValidator(r"\A#[0-9A-Fa-f]{6}\Z")],
    )
    show_categories = models.BooleanField("Категории на главной", default=True)
    show_new = models.BooleanField("Новинки на главной", default=True)
    show_best = models.BooleanField("Бестселлеры на главной", default=True)
    show_deals = models.BooleanField("Скидки на главной", default=True)

    class Meta:
        verbose_name = "Оформление витрины"
        verbose_name_plural = "Оформление витрины"
        constraints = [
            models.CheckConstraint(condition=models.Q(pk=1), name="single_storefront_brand"),
            models.CheckConstraint(condition=models.Q(theme_id__in=StorefrontTheme.values), name="valid_storefront_theme"),
        ]

    def __str__(self):
        return self.name


PROMOTION_ROUTE = re.compile(r"/(?:(catalog)|(?:(category|product)/([1-9][0-9]{0,18})))")


def promotion_target(value):
    collection = re.fullmatch(r"/catalog\?collection=([1-9][0-9]{0,18})", value)
    if collection:
        identifier = int(collection[1])
        return ("collection", identifier) if identifier <= 2**63 - 1 else None
    match = PROMOTION_ROUTE.fullmatch(value)
    if not match:
        return None
    if match[1]:
        return "catalog", None
    identifier = int(match[3])
    return (match[2], identifier) if identifier <= 2**63 - 1 else None


class Promotion(LocalizedContentMixin, models.Model):
    name = models.CharField("Заголовок RU", max_length=100, blank=True)
    name_uz = models.CharField("Заголовок UZ", max_length=100, blank=True)
    subtitle = models.CharField("Подзаголовок RU", max_length=220, blank=True)
    subtitle_uz = models.CharField("Подзаголовок UZ", max_length=220, blank=True)
    image = models.ImageField("Изображение", upload_to="storefront/promotions/")
    link = models.CharField("Внутренняя ссылка", max_length=64, blank=True,
                            help_text="Например: /catalog, /category/12, /product/34.")
    is_published = models.BooleanField("Опубликовано", default=False)
    sort_order = models.PositiveIntegerField("Порядок", default=0)
    starts_at = models.DateTimeField("Начало публикации", null=True, blank=True)
    ends_at = models.DateTimeField("Конец публикации", null=True, blank=True)

    class Meta:
        ordering = ("sort_order", "pk")
        verbose_name = "Промобаннер"
        verbose_name_plural = "Промобаннеры"
        constraints = [models.CheckConstraint(
            condition=(models.Q(starts_at__isnull=True) | models.Q(ends_at__isnull=True)
                       | models.Q(ends_at__gt=models.F("starts_at"))),
            name="promotion_publication_window",
        )]

    def clean(self):
        super().clean()
        if self.link:
            target = promotion_target(self.link)
            if not target:
                raise ValidationError({"link": "Укажите маршрут каталога, категории или опубликованного товара."})
            kind, identifier = target
            if kind == "product" and not Product.objects.filter(pk=identifier, is_published=True).exists():
                raise ValidationError({"link": "Товар должен быть опубликован."})
            if kind == "collection" and not StorefrontCollection.objects.filter(pk=identifier, is_published=True).exists():
                raise ValidationError({"link": "Подборка должна быть опубликована."})
            if kind == "category" and not Category.objects.filter(pk=identifier).exists():
                raise ValidationError({"link": "Категория не найдена."})

    def __str__(self):
        return self.get_localized_name()


class StorefrontCollection(LocalizedContentMixin, models.Model):
    class Kind(models.TextChoices):
        FEATURED = "featured", "Выбор магазина"
        RECOMMENDATIONS = "recommendations", "Рекомендации магазина"
        COLLECTION = "collection", "Подборка"

    name = models.CharField("Название RU", max_length=100, blank=True)
    name_uz = models.CharField("Название UZ", max_length=100, blank=True)
    products = models.ManyToManyField(Product, verbose_name="Товары", related_name="storefront_collections", blank=True)
    kind = models.CharField("Тип", max_length=20, choices=Kind.choices, default=Kind.COLLECTION)
    is_published = models.BooleanField("Опубликовано", default=False)
    show_home = models.BooleanField("На главной", default=True)
    sort_order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        ordering = ("sort_order", "pk")
        verbose_name = "Подборка витрины"
        verbose_name_plural = "Подборки витрины"

    def __str__(self):
        return self.get_localized_name()


class ProductSizeChart(models.Model):
    product = models.OneToOneField(Product, related_name="size_chart", on_delete=models.CASCADE)
    columns = models.JSONField()
    rows = models.JSONField()


class SellerSession(models.Model):
    digest = models.CharField(max_length=64, primary_key=True)
    employee = models.ForeignKey(User, on_delete=models.CASCADE)
    password_marker = models.CharField(max_length=64)
    expires_at = models.DateTimeField(db_index=True)


class SellerLoginLimit(models.Model):
    digest = models.CharField(max_length=64, primary_key=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField(db_index=True)


class SellerOperation(models.Model):
    key = models.UUIDField(primary_key=True)
    employee = models.ForeignKey(User, on_delete=models.PROTECT)
    digest = models.CharField(max_length=64)
    response = models.JSONField(null=True, default=None)
    created_at = models.DateTimeField(auto_now_add=True)


class SellerTelegramLink(models.Model):
    employee = models.OneToOneField(User, on_delete=models.CASCADE, related_name="seller_telegram_link")
    telegram_id = models.PositiveBigIntegerField(unique=True)
    linked_at = models.DateTimeField(auto_now=True)


class SellerTelegramInvitation(models.Model):
    employee = models.OneToOneField(User, on_delete=models.CASCADE, related_name="seller_telegram_invitation")
    digest = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    redeemed_at = models.DateTimeField(null=True)


class SellerOrderDispatch(models.Model):
    event = models.OneToOneField(OrderEvent, on_delete=models.CASCADE)
    sent_at = models.DateTimeField(null=True, db_index=True)
