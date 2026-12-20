from datetime import datetime, time, timedelta
from uuid import uuid4

from django import forms
from django.contrib import admin
from django.contrib.admin.models import LogEntry
from django.contrib.auth.admin import GroupAdmin, UserAdmin
from django.contrib.auth.models import Group, User
from django.contrib.contenttypes.models import ContentType
from django.contrib.admin.widgets import AdminTextInputWidget
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import models, transaction
from django.forms.models import BaseInlineFormSet
from django.http import HttpResponseNotAllowed, HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.template.response import TemplateResponse
from django.urls import path, reverse
from django.utils import timezone
from django.utils.html import format_html, format_html_join
from django.utils.translation import get_language
from django.utils.translation import gettext_lazy as _

from .audiences import Audience
from .storefront_themes import PREVIEWS, StorefrontTheme
from .models import (
    Category,
    CustomerAnonymization,
    FinancialCase,
    Order,
    OrderEvent,
    OrderItem,
    OrderNotification,
    ProductReview,
    Refund,
    RoleChange,
    StoreSettings,
    Product,
    ProductImage,
    ProductVariant,
    Promotion,
    StorefrontBrand,
    StorefrontCollection,
    generate_unique_sku,
    normalize_color,
)
from .services.checkout import OrderError
from .services.customer_data import anonymize_customer, can_anonymize, can_view_customer_contacts
from .services.financial_cases import manage_case
from .services.financial_reporting import can_view_financial_report, financial_report
from .services.order_events import log_financial_denial
from .services.order_lifecycle import (
    TERMINAL, TRANSITIONS, can_confirm_payment, manage_order, requires_refund_before_cancellation,
)
from .services.refunds import PERMISSIONS as REFUND_PERMISSIONS, has_refund_permission, manage_refund
from .services.store_roles import (
    DELEGATED_ROLES, ROLE_LABELS, adjust_stock, audit_variant, group_name, has_staff_permission, roles_of, set_staff_roles,
)



class VariantInlineFormSet(BaseInlineFormSet):
    def clean(self):
        super().clean()
        if any(self.errors):
            return
        combinations = set()
        skus = set()
        for form in self.forms:
            data = form.cleaned_data
            if not data or data.get("DELETE"):
                continue
            key = (
                data.get("size", "").strip().casefold(),
                data.get("color", "").strip().casefold(),
            )
            sku = data.get("sku", "").strip().casefold()
            if key in combinations or (sku and sku in skus):
                raise ValidationError(
                    "SKU и сочетания размера/цвета должны быть уникальны."
                )
            combinations.add(key)

            if sku:
                skus.add(sku)

        if self.instance.pk:
            remaining_colors = {
                normalize_color(form.cleaned_data.get("color", ""))
                for form in self.forms
                if form.cleaned_data and not form.cleaned_data.get("DELETE")
            }
            used_colors = set(
                self.instance.images.exclude(color="").values_list(
                    "color",
                    flat=True,
                )
            )
            if used_colors - remaining_colors:
                raise ValidationError(
                    "Сначала сохраните фотографии удаляемого цвета как общие "
                    "или назначьте им другой цвет. Затем измените варианты."
                )


class ProductVariantForm(forms.ModelForm):
    stock_at_load = forms.IntegerField(required=False, widget=forms.HiddenInput)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance.pk:
            self.initial["stock_at_load"] = self.instance.stock_qty

    def clean(self):
        data = super().clean()
        if self.instance.pk and not data.get("DELETE"):
            current_stock = ProductVariant.objects.select_for_update().values_list(
                "stock_qty", flat=True,
            ).get(pk=self.instance.pk)
            if "stock_qty" not in self.fields:
                self.instance.stock_qty = current_stock
            elif data.get("stock_at_load") != current_stock:
                self.add_error("stock_qty", "Остаток изменился. Обновите страницу перед сохранением.")
        return data

    class Meta:
        model = ProductVariant
        fields = "__all__"
        widgets = {
            "color": AdminTextInputWidget(attrs={"data-preset-picker": "modzone-color-presets"}),
            "size": AdminTextInputWidget(attrs={"data-preset-picker": "modzone-size-presets"}),
        }

    def clean_sku(self):
        sku = (self.cleaned_data.get("sku") or "").strip().upper()

        if not sku:
            self.instance._auto_generated_sku = True
            return generate_unique_sku()

        return sku


class ProductVariantInline(admin.StackedInline):
    verbose_name = _("product variant")
    verbose_name_plural = _("Product variants")
    model = ProductVariant
    form = ProductVariantForm
    formset = VariantInlineFormSet
    extra = 1

    def get_readonly_fields(self, request, obj=None):
        readonly = []
        if not has_staff_permission(request.user, "store.change_variant_price"):
            readonly.extend(("price", "compare_at_price"))
        if not request.user.is_superuser:
            readonly.append("stock_qty")
        return readonly

    def has_add_permission(self, request, obj=None):
        return super().has_add_permission(request, obj) and has_staff_permission(
            request.user, "store.change_variant_price",
        )


class ImageColorChoiceField(forms.ChoiceField):
    def to_python(self, value):
        return normalize_color(super().to_python(value))


class ProductImageForm(forms.ModelForm):
    color = ImageColorChoiceField(
        required=False,
        label=_("Color"),
        help_text=_("A general photo or a color of saved product variants."),
    )

    class Meta:
        model = ProductImage
        fields = "__all__"

    def __init__(self, *args, color_choices=(), **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["color"].choices = [("", _("General photos")), *color_choices]


class ProductImageInlineFormSet(BaseInlineFormSet):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        colors = {}

        if self.is_bound and "variants-TOTAL_FORMS" in self.data:
            try:
                total = int(self.data["variants-TOTAL_FORMS"])
            except (ValueError, TypeError):
                total = 0

            for index in range(min(max(total, 0), 1000)):
                prefix = f"variants-{index}"

                if self.data.get(f"{prefix}-DELETE"):
                    continue

                value = self.data.get(f"{prefix}-color", "")
                key = normalize_color(value)

                if key:
                    colors.setdefault(key, " ".join(value.split()))

        elif self.instance.pk:
            for value in self.instance.variants.values_list(
                "color",
                flat=True,
            ):
                key = normalize_color(value)

                if key:
                    colors.setdefault(key, " ".join(value.split()))

        self.color_choices = sorted(colors.items())

    def get_form_kwargs(self, index):
        kwargs = super().get_form_kwargs(index)
        kwargs["color_choices"] = self.color_choices
        return kwargs


class ProductImageInline(admin.StackedInline):
    verbose_name = _("product photo")
    verbose_name_plural = _("Product images")
    model = ProductImage
    form = ProductImageForm
    formset = ProductImageInlineFormSet
    extra = 1


class CategoryContentForm(forms.ModelForm):
    class Meta:
        model = Category
        fields = "__all__"
        labels = {
            "name": _("Name (RU)"),
            "name_uz": _("Name (UZ)"),
            "parent": _("Parent category"),
        }


class ProductContentForm(forms.ModelForm):
    class Meta:
        model = Product
        fields = "__all__"
        labels = {
            "name": _("Name (RU)"),
            "name_uz": _("Name (UZ)"),
            "description": _("Description (RU)"),
            "description_uz": _("Description (UZ)"),
            "category": _("Category"),
            "is_published": _("Is published"),
        }


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    form = CategoryContentForm
    fields = ("name", "name_uz", "slug", "parent")
    list_display = ("display_name", "parent", "slug")
    list_filter = ("parent",)
    list_select_related = ("parent",)
    autocomplete_fields = ("parent",)
    prepopulated_fields = {"slug": ("name_uz", "name")}
    search_fields = ("name", "name_uz", "slug")

    @admin.display(description=_("Name"), ordering="name")
    def display_name(self, obj):
        return obj.get_localized_name(get_language())


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    change_form_template = "admin/store/product/change_form.html"
    form = ProductContentForm
    list_display = ("display_name", "category", "is_published")
    list_filter = ("is_published", "category")
    search_fields = ("name", "name_uz", "variants__sku")
    list_select_related = ("category",)
    autocomplete_fields = ("category",)
    fieldsets = (
        (
            _("Catalog"),
            {
                "fields": ("category", "is_published"),
            },
        ),
        (
            _("Russian (RU)"),
            {
                "fields": ("name", "description"),
            },
        ),
        (
            _("Uzbek (UZ)"),
            {
                "fields": ("name_uz", "description_uz"),
                "classes": ("collapse",),
            },
        ),
        ("Аудитория", {"fields": ("audience",), "classes": ("collapse",)}),
    )
    inlines = (ProductVariantInline, ProductImageInline)

    def get_object(self, request, object_id, from_field=None):
        obj = super().get_object(request, object_id, from_field)
        if obj is not None and request.method == "POST" and transaction.get_connection().in_atomic_block:
            # Match checkout's lock order: product before variant rows.
            Product.objects.select_for_update().only("pk").get(pk=obj.pk)
        return obj

    def save_formset(self, request, form, formset, change):
        super().save_formset(request, form, formset, change)
        if formset.model is ProductVariant:
            for row in formset.forms:
                if not row.instance.pk or row.cleaned_data.get("DELETE"):
                    continue
                for key in ("price", "compare_at_price", "stock_qty"):
                    if key in row.changed_data:
                        audit_variant(request.user, row.instance, key, row.initial.get(key), getattr(row.instance, key))

    @admin.display(description=_("Name"), ordering="name")
    def display_name(self, obj):
        return obj.get_localized_name(get_language())

    class Media:
        js = (
            "store/admin/product_color_choices.js",
            "store/admin/product_variant_presets.js",
        )

@admin.register(ProductReview)
class ProductReviewAdmin(admin.ModelAdmin):
    list_display = ("product", "customer", "rating", "status", "updated_at")
    list_filter = ("status", "rating", ("product", admin.RelatedOnlyFieldListFilter))
    list_select_related = ("product", "customer")
    readonly_fields = ("product", "customer", "purchase", "rating", "text", "created_at", "updated_at", "photos")
    fields = (*readonly_fields, "status", "seller_response")
    actions = ("publish_reviews", "reject_reviews")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.display(description="Фотографии")
    def photos(self, obj):
        return format_html_join(" ", '<a href="{}"><img src="{}" width="100" loading="lazy" alt=""></a>', (
            (url, url) for url in (reverse("store:review-photo", args=(photo.pk,)) for photo in obj.photos.all())
        ))

    def save_model(self, request, obj, form, change):
        fields = set(form.changed_data) & {"status", "seller_response"}
        if fields:
            obj.save(update_fields=fields | {"updated_at"})

    @admin.action(description="Опубликовать выбранные отзывы", permissions=["change"])
    def publish_reviews(self, request, queryset):
        queryset.update(status=ProductReview.Status.PUBLISHED, updated_at=timezone.now())

    @admin.action(description="Отклонить выбранные отзывы", permissions=["change"])
    def reject_reviews(self, request, queryset):
        queryset.update(status=ProductReview.Status.REJECTED, updated_at=timezone.now())


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    can_delete = False
    fields = ("product_name", "product", "variant", "color", "size", "quantity", "price", "line_subtotal")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False


def may_read_order_contacts(actor, order):
    return can_view_customer_contacts(actor) or bool(
        order and order.status in TRANSITIONS and has_staff_permission(actor, "store.view_active_customer_contacts")
    )


class OrderEventInline(admin.TabularInline):
    model = OrderEvent
    extra = 0
    can_delete = False
    fields = ("kind", "actor", "previous_status", "status", "amount", "note", "created_at")
    readonly_fields = fields

    def get_fields(self, request, obj=None):
        return self.get_readonly_fields(request, obj)

    def get_readonly_fields(self, request, obj=None):
        return self.fields if may_read_order_contacts(request.user, obj) else tuple(
            field for field in self.fields if field != "note"
        )

    def get_queryset(self, request):
        return super().get_queryset(request).filter(refund__isnull=True, financial_case__isnull=True).exclude(
            kind="verify_payment",
        )

    def has_add_permission(self, request, obj=None):
        return False


class RefundOperationForm(forms.Form):
    operation = forms.ChoiceField(label="Действие")
    key = forms.UUIDField(widget=forms.HiddenInput)
    reason = forms.CharField(label="Причина", required=False, max_length=320)
    reference = forms.CharField(label="Внутренняя ссылка или номер подтверждения", required=False, max_length=160)
    amount = forms.DecimalField(label="Фактически возвращённая сумма", required=False, max_digits=22, decimal_places=2)
    currency = forms.ChoiceField(label="Валюта", required=False, choices=[("", "—"), (Refund.CURRENCY, Refund.CURRENCY)])
    no_money_moved = forms.BooleanField(label="Подтверждаю, что деньги не переводились", required=False)

    def __init__(self, *args, allowed, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["operation"].choices = [
            (operation, label) for operation, label in (
                ("request", "Запросить полный возврат"),
                ("confirm", "Подтвердить выполненный возврат"),
                ("mark_uncertain", "Отправить на сверку"),
                ("withdraw", "Отозвать запрос без перевода денег"),
            ) if operation in allowed
        ]


class FinancialCaseForm(forms.Form):
    operation = forms.ChoiceField(label="Действие", choices=[
        ("open", "Открыть дело"),
        ("record_late_transfer", "Записать подтверждённый поздний перевод"),
        ("resolve", "Закрыть дело сверки"),
    ])
    key = forms.UUIDField(widget=forms.HiddenInput)
    case_id = forms.IntegerField(label="Номер открытого дела", min_value=1, required=False)
    category = forms.ChoiceField(label="Категория нового дела", choices=[("", "—"), *FinancialCase.Category.choices],
                                 required=False)
    amount = forms.DecimalField(label="Сумма", required=False, min_value=0, max_digits=22, decimal_places=2)
    currency = forms.CharField(label="Валюта", max_length=3, required=False)
    reference = forms.CharField(label="Номер операции или закрытая ссылка на подтверждение", max_length=160, required=False)
    reason = forms.CharField(label="Причина / итог сверки", max_length=500)


class FinancialReportForm(forms.Form):
    start = forms.DateField(label="Дата с", widget=forms.DateInput(attrs={"type": "date"}))
    end = forms.DateField(label="Дата по включительно", widget=forms.DateInput(attrs={"type": "date"}))

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("start") and cleaned.get("end"):
            if cleaned["start"] > cleaned["end"] or cleaned["end"].year >= 9999:
                raise forms.ValidationError("Проверьте начало и конец периода.")
        return cleaned


class OrderOperationForm(forms.Form):
    operation = forms.ChoiceField(label="Действие")
    amount = forms.DecimalField(label="Сумма в UZS", required=False, min_value=0, max_digits=12, decimal_places=2)
    note = forms.CharField(label="Примечание", required=False, max_length=500, widget=forms.Textarea)
    payment_reference = forms.CharField(label="Номер подтверждения входящего перевода", max_length=160, required=False)
    sellable_return = forms.BooleanField(label="Товар на складе и пригоден к продаже", required=False)

    def __init__(self, *args, order, payment_confirmation_allowed, order_processing_allowed, **kwargs):
        super().__init__(*args, **kwargs)
        transitions = TRANSITIONS.get(order.status, set())
        if order.payment_status == Order.PaymentStatus.REFUND_PENDING:
            transitions = set()
        elif requires_refund_before_cancellation(order):
            transitions = transitions - {Order.Status.CANCELLED}
        choices = [(value, label) for value, label in Order.Status.choices if value in transitions]
        if order.total_price is None and order.fulfillment == Order.Fulfillment.DELIVERY and order.status not in TERMINAL:
            choices.append(("confirm_fee", "Подтвердить стоимость доставки"))
        if (payment_confirmation_allowed and order.total_price is not None
                and order.payment_status == Order.PaymentStatus.UNPAID
                and order.status not in TERMINAL - {Order.Status.DELIVERED}
                and (order.payment_method != Order.Payment.CASH or order.status == Order.Status.DELIVERED)):
            choices.append(("verify_payment", "Подтвердить оплату вручную"))
        if order.status == Order.Status.DISPATCHED and not order.delivery_attempted:
            choices.append(("mark_attempted", "Отметить попытку доставки"))
        if order.delivery_attempted:
            choices.append(("record_expense", "Записать расход продавца"))
        if (order.status in {Order.Status.FAILED, Order.Status.REFUSED}
                or (order.status == Order.Status.CANCELLED and order.payment_status == Order.PaymentStatus.REFUNDED)
                ) and not order.stock_restored:
            choices.append(("restock_return", "Подтвердить возврат товара на склад"))
        if not order_processing_allowed:
            choices = [(operation, label) for operation, label in choices if operation == "verify_payment"]
        self.fields["operation"].choices = [("", "Выберите действие"), *choices]


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("number", "status", "payment_status", "fulfillment", "total_price", "created_at")
    contact_fields = ("user", "customer_name", "phone", "address", "comment", "delivery_note")
    list_filter = ("status", "payment_status", "fulfillment", "payment_method")
    search_fields = ("=pk", "items__product_name")

    def get_exclude(self, request, obj=None):
        if not may_read_order_contacts(request.user, obj):
            return (*self.exclude, *self.contact_fields)
        return self.exclude

    def get_readonly_fields(self, request, obj=None):
        fields = super().get_readonly_fields(request, obj)
        if not may_read_order_contacts(request.user, obj):
            fields = tuple(field for field in fields if field not in self.contact_fields)
            if has_staff_permission(request.user, "store.view_masked_customer_contacts"):
                fields += ("masked_phone",)
        return fields

    @admin.display(description="Контакт (маскированный)")
    def masked_phone(self, order):
        return f"•••{order.phone[-2:]}" if order.phone else "—"

    def get_search_fields(self, request):
        if can_view_customer_contacts(request.user):
            return (*self.search_fields, "customer_name", "phone")
        return self.search_fields
    inlines = (OrderItemInline, OrderEventInline)
    exclude = ("request_digest", "idempotency_key")
    readonly_fields = ("number",) + tuple(
        field.name for field in Order._meta.fields if field.name not in {"id", "request_digest", "idempotency_key"}
    )
    change_form_template = "admin/store/order/change_form.html"
    change_list_template = "admin/store/order/change_list.html"

    def changelist_view(self, request, extra_context=None):
        return super().changelist_view(request, {
            **(extra_context or {}), "can_view_financial_report": can_view_financial_report(request.user),
            "can_assign_roles": has_staff_permission(request.user, "store.assign_store_roles"),
        })

    def get_search_results(self, request, queryset, search_term):
        if search_term.upper().startswith("MZ-") and search_term[3:].isdigit():
            search_term = search_term[3:]
        return super().get_search_results(request, queryset, search_term)

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def change_view(self, request, object_id, form_url="", extra_context=None):
        if request.method not in {"GET", "HEAD"}:
            return HttpResponseNotAllowed(["GET", "HEAD"])
        context = {
            **(extra_context or {}), "show_save": False, "show_save_and_continue": False,
            "can_reconcile": has_refund_permission(request.user, "reconcile_refund"),
            "can_manage_refunds": any(has_refund_permission(request.user, codename)
                                      for codename in set(REFUND_PERMISSIONS.values())),
        }
        view = super().change_view(request, object_id, form_url, context)
        order = getattr(view, "context_data", {}).get("original") if hasattr(view, "context_data") else None
        if order is not None and may_read_order_contacts(request.user, order):
            self.log_change(request, order, "Customer contact fields viewed")
            if can_anonymize(request.user):
                view.context_data["privacy_customer_id"] = order.user_id
        if order is not None and can_confirm_payment(request.user):
            view.context_data["can_confirm_incoming_payment"] = True
        return view

    def get_urls(self):
        return [
            path("financial-report/", self.admin_site.admin_view(self.financial_report), name="store_financial_report"),
            path("<int:pk>/reconciliation/", self.admin_site.admin_view(self.reconciliation), name="store_order_reconciliation"),
            path("<int:pk>/operations/", self.admin_site.admin_view(self.operations), name="store_order_operations"),
            path("<int:pk>/refund/", self.admin_site.admin_view(self.refund), name="store_order_refund"),
            *super().get_urls(),
        ]

    def financial_report(self, request):
        if not can_view_financial_report(request.user):
            log_financial_denial(None, request.user, "report")
            raise PermissionDenied
        if request.method not in {"GET", "HEAD"}:
            return HttpResponseNotAllowed(["GET", "HEAD"])
        today = timezone.localdate()
        form = FinancialReportForm(request.GET or {"start": today - timedelta(days=29), "end": today})
        report = None
        if form.is_valid():
            start = timezone.make_aware(datetime.combine(form.cleaned_data["start"], time.min))
            end = timezone.make_aware(datetime.combine(form.cleaned_data["end"] + timedelta(days=1), time.min))
            report = financial_report(request.user, start, end)
        return TemplateResponse(request, "admin/store/order/financial_report.html", {
            **self.admin_site.each_context(request), "title": "Финансовый отчёт", "form": form, "report": report,
            "methods": Order.Payment.choices, "can_reconcile": has_refund_permission(request.user, "reconcile_refund"),
        })

    def reconciliation(self, request, pk):
        if not has_refund_permission(request.user, "reconcile_refund"):
            log_financial_denial(pk, request.user, "reconciliation")
            raise PermissionDenied
        order = get_object_or_404(self.get_queryset(request), pk=pk)
        form = FinancialCaseForm(request.POST or None, initial={"key": uuid4()})
        if not can_confirm_payment(request.user):
            if request.method == "POST" and request.POST.get("operation") == "record_late_transfer":
                log_financial_denial(pk, request.user, "reconciliation:record_late_transfer")
                raise PermissionDenied
            form.fields["operation"].choices = [item for item in form.fields["operation"].choices
                                                 if item[0] != "record_late_transfer"]
        if request.method == "POST" and form.is_valid():
            try:
                manage_case(pk, request.user, **form.cleaned_data)
            except OrderError as error:
                if error.code == "forbidden":
                    raise PermissionDenied from error
                errors = {
                    "financial_case_not_open": "Укажите открытое дело этого заказа.",
                    "financial_reference_conflict": "Номер уже связан с подтверждённой входящей операцией.",
                    "financial_key_conflict": "Повторная отправка с изменениями. Обновите форму.",
                    "late_transfer_ineligible": "Поздний перевод недоступен для этого дела или уже записан.",
                    "late_transfer_evidence_required": "Укажите положительную сумму в UZS и номер подтверждения.",
                }
                form.add_error(None, errors.get(error.code, "Проверьте данные дела и выбранное действие."))
            else:
                return HttpResponseRedirect(request.path)
        events = order.events.filter(
            ~models.Q(refund__isnull=True, financial_case__isnull=True) | models.Q(kind="verify_payment"),
        ).select_related("actor").order_by("created_at", "pk")
        return TemplateResponse(request, "admin/store/order/reconciliation.html", {
            **self.admin_site.each_context(request), "title": "Финансовая сверка", "order": order, "form": form,
            "cases": order.financial_cases.select_related("responsible").order_by("-pk"), "events": events,
        })

    def refund(self, request, pk):
        allowed = {action for action, codename in REFUND_PERMISSIONS.items()
                   if has_refund_permission(request.user, codename)}
        if not allowed or (request.method == "POST" and request.POST.get("operation") not in allowed):
            log_financial_denial(pk, request.user, "refund_admin")
            raise PermissionDenied
        order = get_object_or_404(self.get_queryset(request), pk=pk)
        form = RefundOperationForm(request.POST or None, allowed=allowed, initial={"key": uuid4()})
        if request.method == "POST" and form.is_valid():
            try:
                manage_refund(pk, request.user, **form.cleaned_data)
            except OrderError as error:
                if error.code == "forbidden":
                    raise PermissionDenied from error
                errors = {
                    "refund_not_eligible": "Заказ не допускает полный возврат на текущем этапе.",
                    "refund_not_pending": "Нет открытого запроса на возврат.",
                    "refund_reason_required": "Укажите причину.",
                    "payment_reconciliation_required": "Нужна ручная сверка исходного платежа.",
                    "refund_evidence_required": "Сверьте сумму, валюту и номер подтверждения возврата.",
                    "refund_reconciliation_required": "Укажите причину и подтвердите отсутствие перевода. "
                                                      "Для спорного результата нужна ссылка на сверку.",
                    "refund_reference_conflict": "Этот номер подтверждения уже использован.",
                    "refund_idempotency_conflict": "Повторная отправка с изменениями. Обновите форму.",
                }
                form.add_error(None, errors.get(error.code, "Операция отклонена. Проверьте введённые сведения."))
            else:
                self.message_user(request, "Операция записана.")
                return HttpResponseRedirect(request.path)
        return TemplateResponse(request, "admin/store/order/refund.html", {
            **self.admin_site.each_context(request), "title": "Возврат оплаты", "order": order,
            "form": form, "refunds": order.refunds.prefetch_related("events").order_by("-pk"),
        })

    def operations(self, request, pk):
        order = get_object_or_404(self.get_queryset(request), pk=pk, idempotency_key__isnull=False)
        can_change = self.has_change_permission(request, order)
        payment_confirmation_allowed = can_confirm_payment(request.user)
        can_confirm_in_admin = payment_confirmation_allowed and self.has_view_or_change_permission(request, order)
        if request.method == "POST":
            if request.POST.get("operation") == "verify_payment":
                if not can_confirm_in_admin:
                    log_financial_denial(pk, request.user, "verify_payment")
                    raise PermissionDenied
            elif not can_change:
                raise PermissionDenied
        if not (can_change or can_confirm_in_admin):
            raise PermissionDenied
        form = OrderOperationForm(
            request.POST or None, order=order, payment_confirmation_allowed=can_confirm_in_admin,
            order_processing_allowed=can_change,
        )
        if request.method == "POST" and form.is_valid():
            try:
                manage_order(pk, request.user, **form.cleaned_data)
            except OrderError as error:
                if error.code == "forbidden":
                    raise PermissionDenied from error
                messages_by_code = {
                    "paid_order_cancellation_forbidden": "Оплата подтверждена. Прямая отмена недоступна.",
                    "delivery_fee_pending": "Сначала подтвердите стоимость доставки.",
                    "wrong_fulfillment": "Действие не подходит к способу получения.",
                    "delivery_reason_required": "Укажите причину.",
                    "amount_required": "Укажите сумму.",
                    "payment_evidence_required": "Сверьте итог заказа и укажите номер входящего перевода.",
                    "financial_reference_conflict": "Номер не совпадает с записью или уже использован.",
                    "payment_not_verifiable": "Для оплаты при получении сначала завершите заказ.",
                    "expense_not_allowed": "Укажите сумму расхода после попытки доставки.",
                    "stock_limit": "Возврат превысит допустимый остаток. Проверьте склад.",
                    "sellable_return_required": "Подтвердите, что товар на складе и пригоден к продаже.",
                    "refund_blocks_fulfillment": "Обработка заказа приостановлена до разрешения возврата.",
                }
                form.add_error(None, messages_by_code.get(error.code, "Действие недоступно в текущем состоянии заказа."))
            else:
                self.message_user(request, "Действие сохранено.")
                return HttpResponseRedirect(reverse("admin:store_order_change", args=[pk]))
        return TemplateResponse(request, "admin/store/order/operations.html", {
            **self.admin_site.each_context(request), "title": f"Действия с заказом {order.number}",
            "form": form, "order": order, "opts": self.model._meta,
        })


@admin.register(StoreSettings)
class StoreSettingsAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return not StoreSettings.objects.exists() and super().has_add_permission(request)

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(OrderNotification)
class OrderNotificationAdmin(admin.ModelAdmin):
    list_display = ("event", "state", "attempts", "available_at")
    list_filter = ("state",)
    readonly_fields = ("event", "recipient", "preference", "state", "attempts", "available_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class StorefrontBrandForm(forms.ModelForm):
    audiences = forms.MultipleChoiceField(
        label="Аудитории магазина", choices=Audience.choices, required=False, widget=forms.CheckboxSelectMultiple,
    )

    class Meta:
        model = StorefrontBrand
        fields = (
            "name", "logo", "tagline", "tagline_uz", "theme_id", "show_new", "show_deals", "audiences",
            "contact_phone", "contact_address", "contact_telegram", "contact_hours", "contact_terms",
        )
        widgets = {"theme_id": forms.RadioSelect}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["theme_id"].choices = [
            (
                value,
                format_html(
                    '<strong>{}</strong> · {} <span aria-hidden="true">'
                    '<span style="color:{}">●</span> <span style="color:{}">●</span> '
                    '<span style="color:{}">●</span></span>',
                    label, PREVIEWS[value][0], *PREVIEWS[value][1],
                ),
            )
            for value, label in StorefrontTheme.choices
        ]


@admin.register(StorefrontBrand)
class StorefrontBrandAdmin(admin.ModelAdmin):
    form = StorefrontBrandForm
    list_display = ("name", "theme_id")

    def has_add_permission(self, request):
        return not StorefrontBrand.objects.exists() and super().has_add_permission(request)


@admin.register(Promotion)
class PromotionAdmin(admin.ModelAdmin):
    list_display = ("name", "name_uz", "is_published", "starts_at", "ends_at", "sort_order")
    list_filter = ("is_published",)
    search_fields = ("name", "name_uz")


@admin.register(StorefrontCollection)
class StorefrontCollectionAdmin(admin.ModelAdmin):
    list_display = ("name", "name_uz", "kind", "is_published", "show_home", "sort_order")
    list_filter = ("kind", "is_published", "show_home")
    search_fields = ("name", "name_uz")
    autocomplete_fields = ("products",)


@admin.register(Refund)
class RefundAdmin(admin.ModelAdmin):
    list_display = ("order", "state", "amount", "currency", "requested_by", "created_at")
    list_filter = ("state", "method")
    list_select_related = ("order", "requested_by")
    readonly_fields = tuple(field.name for field in Refund._meta.fields)
    actions = None

    def has_view_permission(self, request, obj=None):
        return super().has_view_permission(request, obj) or any(
            has_refund_permission(request.user, codename) for codename in set(REFUND_PERMISSIONS.values())
        )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(FinancialCase)
class FinancialCaseAdmin(admin.ModelAdmin):
    list_display = ("order", "category", "responsible", "created_at", "resolved_at", "reconciliation_link")
    list_filter = ("category", ("resolved_at", admin.EmptyFieldListFilter))
    list_select_related = ("order", "responsible")
    readonly_fields = tuple(field.name for field in FinancialCase._meta.fields)
    actions = None

    @admin.display(description="Действия")
    def reconciliation_link(self, case):
        return format_html('<a href="{}">Открыть сверку</a>', reverse("admin:store_order_reconciliation", args=[case.order_id]))

    def has_view_permission(self, request, obj=None):
        return has_refund_permission(request.user, "reconcile_refund")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class AnonymizationForm(forms.Form):
    reason = forms.ChoiceField(label="Основание обезличивания", choices=CustomerAnonymization.Reason.choices)


admin.site.unregister(User)


@admin.register(User)
class ProtectedUserAdmin(UserAdmin):
    def get_actions(self, request):
        actions = super().get_actions(request)
        actions.pop("delete_selected", None)
        return actions

    def has_delete_permission(self, request, obj=None):
        return bool(request.user.is_superuser and obj and obj.is_staff and super().has_delete_permission(request, obj))

    def has_change_permission(self, request, obj=None):
        return (request.user.is_superuser and super().has_change_permission(request, obj)
                and not (obj and hasattr(obj, "anonymization")))

    def has_add_permission(self, request):
        return request.user.is_superuser and super().has_add_permission(request)

    def has_view_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_view_permission(request, obj)

    def get_urls(self):
        return [
            path("store-roles/", self.admin_site.admin_view(self.staff_roles), name="store_staff_roles"),
            path("<int:pk>/anonymize/", self.admin_site.admin_view(self.anonymize), name="store_customer_anonymize"),
            *super().get_urls(),
        ]

    def staff_roles(self, request):
        if not has_staff_permission(request.user, "store.assign_store_roles"):
            raise PermissionDenied

        class StaffRoleForm(forms.Form):
            employee = forms.IntegerField(label="ID сотрудника", min_value=1)
            roles = forms.MultipleChoiceField(label="Роли", required=False, widget=forms.CheckboxSelectMultiple)
            enabled = forms.BooleanField(label="Доступ включён", required=False, initial=True)

        form = StaffRoleForm(request.POST or None)
        allowed = set(ROLE_LABELS) - {"customer"} if request.user.is_superuser else DELEGATED_ROLES
        form.fields["roles"].choices = [(role, label) for role, label in ROLE_LABELS.items() if role in allowed]
        if request.method == "POST" and form.is_valid():
            try:
                set_staff_roles(form.cleaned_data["employee"], request.user, form.cleaned_data["roles"],
                                form.cleaned_data["enabled"])
            except User.DoesNotExist:
                form.add_error("employee", "Сотрудник не найден.")
            except OrderError as error:
                if error.code == "forbidden":
                    raise PermissionDenied from error
                form.add_error(None, "Проверьте сочетание ролей и запуск provision_store_roles.")
            else:
                return HttpResponseRedirect(request.path)
        employees = User.objects.filter(is_staff=True, is_superuser=False).prefetch_related("groups").order_by("pk")
        return TemplateResponse(request, "admin/store/staff_roles.html", {
            **self.admin_site.each_context(request), "title": "Роли сотрудников", "form": form,
            "employees": [(employee, roles_of(employee)) for employee in employees],
        })

    def anonymize(self, request, pk):
        if not can_anonymize(request.user):
            raise PermissionDenied
        customer = get_object_or_404(User, pk=pk, is_staff=False, is_superuser=False)
        form = AnonymizationForm(request.POST or None)
        if request.method == "POST" and form.is_valid():
            try:
                anonymize_customer(customer.pk, request.user, form.cleaned_data["reason"])
            except OrderError as error:
                if error.code == "forbidden":
                    raise PermissionDenied from error
                form.add_error(None, "Сначала закройте активные заказы, финансовые исключения и отправку уведомлений.")
            else:
                return HttpResponseRedirect(request.path)
        return TemplateResponse(request, "admin/store/customer_anonymize.html", {
            **self.admin_site.each_context(request), "title": "Обезличивание клиента",
            "customer_id": customer.pk, "completed": hasattr(customer, "anonymization"), "form": form,
        })


admin.site.unregister(Group)


@admin.register(Group)
class ProtectedGroupAdmin(GroupAdmin):
    def has_view_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_view_permission(request, obj)

    def has_add_permission(self, request):
        return request.user.is_superuser and super().has_add_permission(request)

    def has_change_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_delete_permission(request, obj)


class ReadOnlyAuditAdmin(admin.ModelAdmin):
    actions = None

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(RoleChange)
class RoleChangeAdmin(ReadOnlyAuditAdmin):
    list_display = ("actor", "employee", "created_at", "enabled")


@admin.register(CustomerAnonymization)
class CustomerAnonymizationAdmin(ReadOnlyAuditAdmin):
    list_display = ("customer_id", "actor", "reason", "created_at")


class StockAdjustmentForm(forms.Form):
    expected = forms.IntegerField(widget=forms.HiddenInput)
    stock = forms.IntegerField(label="Новый остаток", min_value=0, max_value=2**31 - 1)
    reason = forms.ChoiceField(label="Причина", choices=[
        ("count", "Инвентаризация"), ("receipt", "Поступление"), ("correction", "Корректировка"),
    ])


@admin.register(ProductVariant)
class InventoryAdmin(ReadOnlyAuditAdmin):
    list_display = ("sku", "product", "size", "color", "stock_qty", "stock_link")
    fields = ("sku", "product", "size", "color", "stock_qty", "is_active")
    list_select_related = ("product",)
    search_fields = ("sku", "product__name", "product__name_uz")

    @admin.display(description="Склад")
    def stock_link(self, variant):
        return format_html('<a href="{}">Остаток и история</a>', reverse("admin:store_variant_stock", args=[variant.pk]))

    def get_urls(self):
        return [
            path("<int:pk>/stock/", self.admin_site.admin_view(self.stock), name="store_variant_stock"),
            *super().get_urls(),
        ]

    def stock(self, request, pk):
        if not has_staff_permission(request.user, "store.adjust_variant_stock"):
            raise PermissionDenied
        variant = get_object_or_404(ProductVariant, pk=pk)
        form = StockAdjustmentForm(request.POST or None, initial={"expected": variant.stock_qty, "stock": variant.stock_qty})
        if request.method == "POST" and form.is_valid():
            try:
                adjust_stock(pk, request.user, **form.cleaned_data)
            except OrderError as error:
                if error.code == "forbidden":
                    raise PermissionDenied from error
                form.add_error(None, "Остаток изменился. Обновите страницу перед повтором.")
            else:
                return HttpResponseRedirect(request.path)
        history = LogEntry.objects.filter(
            content_type=ContentType.objects.get_for_model(variant), object_id=str(pk),
        ).select_related("user").order_by("-action_time")
        if not has_staff_permission(request.user, "store.change_variant_price"):
            history = history.filter(user=request.user)
        return TemplateResponse(request, "admin/store/stock.html", {
            **self.admin_site.each_context(request), "title": "Корректировка остатков",
            "variant": variant, "form": form, "history": history,
        })
