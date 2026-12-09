import json

from django.contrib.auth import get_user_model
from django.test import TestCase

from store.models import ProductImage, ProductVariant


class AdminLabelsTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_superuser(
            'labels', 'labels@example.test', 'test-password',
        )
        self.client.force_login(user)

    def test_inline_labels_and_add_buttons_in_both_languages(self):
        expected = {
            'ru': {
                'variant_heading': 'Варианты товара',
                'variant_one': 'Вариант товара',
                'image_heading': 'Фотографии товара',
                'image_one': 'Фотографию товара',
                'variant': {'size': 'Размер', 'color': 'Цвет',
                            'sku': 'Артикул (SKU)', 'price': 'Цена',
                            'stock_qty': 'Остаток', 'is_active': 'Активен'},
                'image': {'image': 'Изображение', 'alt': 'Описание изображения',
                          'sort_order': 'Порядок отображения', 'color': 'Цвет'},
            },
            'uz': {
                'variant_heading': 'Mahsulot variantlari',
                'variant_one': 'Mahsulot varianti',
                'image_heading': 'Mahsulot fotosuratlari',
                'image_one': 'Mahsulot fotosurati',
                'variant': {'size': 'O‘lcham', 'color': 'Rang',
                            'sku': 'Artikul (SKU)', 'price': 'Narx',
                            'stock_qty': 'Qoldiq', 'is_active': 'Faol'},
                'image': {'image': 'Rasm', 'alt': 'Rasm tavsifi',
                          'sort_order': 'Ko‘rsatish tartibi', 'color': 'Rang'},
            },
        }
        for lang, labels in expected.items():
            with self.subTest(lang=lang):
                self.client.post('/admin/set-language/', {'language': lang})
                response = self.client.get('/admin/store/product/add/')
                for inline in response.context['inline_admin_formsets']:
                    if inline.opts.model is ProductVariant:
                        prefix = 'variant'
                    elif inline.opts.model is ProductImage:
                        prefix = 'image'
                    else:
                        continue
                    self.assertEqual(str(inline.opts.verbose_name_plural),
                                     labels[prefix + '_heading'])
                    self.assertContains(response, labels[prefix + '_heading'])
                    for name, label in labels[prefix].items():
                        self.assertEqual(str(inline.formset.empty_form.fields[name].label), label)
                    options = json.loads(inline.inline_formset_data())['options']
                    self.assertIn(labels[prefix + '_one'], options['addText'])
                    self.assertNotIn('Add another', options['addText'])

    def test_category_product_labels_and_model_titles(self):
        for lang, parent, category, publication, heading in (
            ('ru', 'Родительская категория', 'Категория', 'Опубликован', 'Товары'),
            ('uz', 'Ota kategoriya', 'Kategoriya', 'Chop etilgan', 'Mahsulotlar'),
        ):
            self.client.post('/admin/set-language/', {'language': lang})
            response = self.client.get('/admin/store/category/add/')
            fields = response.context['adminform'].form.fields
            self.assertEqual(str(fields['parent'].label), parent)
            self.assertNotEqual(str(fields['slug'].label), 'Slug')
            response = self.client.get('/admin/store/product/add/')
            fields = response.context['adminform'].form.fields
            self.assertEqual(str(fields['category'].label), category)
            self.assertEqual(str(fields['is_published'].label), publication)
            self.assertContains(response, heading)
