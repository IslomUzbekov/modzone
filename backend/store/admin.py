from django.contrib import admin
from django.core.exceptions import ValidationError
from django.forms.models import BaseInlineFormSet

from .models import Category, Product, ProductImage, ProductVariant


class VariantInlineFormSet(BaseInlineFormSet):
    def clean(self):
        super().clean()
        if any(self.errors):
            return
        combinations = set()
        skus = set()
        for form in self.forms:
            data = form.cleaned_data
            if not data or data.get('DELETE'):
                continue
            key = (data.get('size', '').strip().casefold(),
                   data.get('color', '').strip().casefold())
            sku = data.get('sku', '').strip().casefold()
            if key in combinations or sku in skus:
                raise ValidationError(
                    'SKU и сочетания размера/цвета должны быть уникальны.'
                )
            combinations.add(key)
            skus.add(sku)


class ProductVariantInline(admin.TabularInline):
    model = ProductVariant
    formset = VariantInlineFormSet
    extra = 1


class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 1


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('name', 'parent', 'slug')
    list_filter = ('parent',)
    list_select_related = ('parent',)
    autocomplete_fields = ('parent',)
    prepopulated_fields = {'slug': ('name',)}
    search_fields = ('name', 'slug')


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('name', 'category', 'is_published')
    list_filter = ('is_published', 'category')
    search_fields = ('name', 'variants__sku')
    list_select_related = ('category',)
    autocomplete_fields = ('category',)
    fields = ('name', 'description', 'category', 'is_published')
    inlines = (ProductVariantInline, ProductImageInline)
