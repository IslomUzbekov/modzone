from django import forms
from django.contrib import admin
from django.contrib.admin.widgets import AdminTextInputWidget
from django.core.exceptions import ValidationError
from django.forms.models import BaseInlineFormSet
from django.utils.translation import get_language
from django.utils.translation import gettext_lazy as _

from .models import (
    Category,
    Product,
    ProductImage,
    ProductVariant,
    generate_unique_sku,
    normalize_color,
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
    )
    inlines = (ProductVariantInline, ProductImageInline)

    @admin.display(description=_("Name"), ordering="name")
    def display_name(self, obj):
        return obj.get_localized_name(get_language())

    class Media:
        js = (
            "store/admin/product_color_choices.js",
            "store/admin/product_variant_presets.js",
        )
