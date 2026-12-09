from django import forms
from django.contrib import admin
from django.core.exceptions import ValidationError
from django.forms.models import BaseInlineFormSet

from .models import (
    Category, Product, ProductImage, ProductVariant, normalize_color,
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
        if self.instance.pk:
            remaining_colors = {
                normalize_color(form.cleaned_data.get('color', ''))
                for form in self.forms
                if form.cleaned_data and not form.cleaned_data.get('DELETE')
            }
            used_colors = set(self.instance.images.exclude(color='').values_list(
                'color', flat=True,
            ))
            if used_colors - remaining_colors:
                raise ValidationError(
                    'Сначала сохраните фотографии удаляемого цвета как общие '
                    'или назначьте им другой цвет. Затем измените варианты.'
                )


class ProductVariantInline(admin.TabularInline):
    model = ProductVariant
    formset = VariantInlineFormSet
    extra = 1


class ImageColorChoiceField(forms.ChoiceField):
    def to_python(self, value):
        return normalize_color(super().to_python(value))


class ProductImageForm(forms.ModelForm):
    color = ImageColorChoiceField(
        required=False, label='Цвет',
        help_text='Общее фото или цвет уже сохранённых вариантов товара.',
    )

    class Meta:
        model = ProductImage
        fields = '__all__'

    def __init__(self, *args, color_choices=(), **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['color'].choices = [('', 'Общие фотографии'), *color_choices]


class ProductImageInlineFormSet(BaseInlineFormSet):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        colors = {}
        if self.instance.pk:
            for value in self.instance.variants.values_list('color', flat=True):
                key = normalize_color(value)
                if key:
                    colors.setdefault(key, ' '.join(value.split()))
        self.color_choices = sorted(colors.items())

    def get_form_kwargs(self, index):
        kwargs = super().get_form_kwargs(index)
        kwargs['color_choices'] = self.color_choices
        return kwargs


class ProductImageInline(admin.TabularInline):
    model = ProductImage
    form = ProductImageForm
    formset = ProductImageInlineFormSet
    extra = 1


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    fields = ('name', 'slug', 'parent')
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
