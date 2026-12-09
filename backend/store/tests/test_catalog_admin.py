import tempfile
from io import BytesIO

from PIL import Image
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from store.models import Category, Product


class CatalogAdminTests(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        override = override_settings(MEDIA_ROOT=directory.name)
        override.enable()
        self.addCleanup(override.disable)
        self.admin = get_user_model().objects.create_superuser(
            'admin', 'admin@example.test', 'test-password',
        )
        self.client.force_login(self.admin)
        self.category = Category.objects.create(name='Accessories', slug='acc')

    def payload(self):
        data = {
            'name': 'Shoes', 'description': 'Description',
            'category': str(self.category.pk), 'is_published': 'on',
            'variants-TOTAL_FORMS': '2', 'variants-INITIAL_FORMS': '0',
            'variants-MIN_NUM_FORMS': '0', 'variants-MAX_NUM_FORMS': '1000',
            'images-TOTAL_FORMS': '2', 'images-INITIAL_FORMS': '0',
            'images-MIN_NUM_FORMS': '0', 'images-MAX_NUM_FORMS': '1000',
            '_save': 'Save',
        }
        for i in range(2):
            data.update({
                f'variants-{i}-sku': f'SHOE-{i}',
                f'variants-{i}-size': str(38 + i),
                f'variants-{i}-color': 'Blue',
                f'variants-{i}-price': '125000.00',
                f'variants-{i}-stock_qty': '3',
                f'variants-{i}-is_active': 'on',
                f'images-{i}-sort_order': str(i),
                f'images-{i}-alt': f'Photo {i}',
            })
            image = BytesIO()
            Image.new('RGB', (2, 2), 'blue').save(image, format='PNG')
            data[f'images-{i}-image'] = SimpleUploadedFile(
                f'photo-{i}.png', image.getvalue(), content_type='image/png',
            )
        return data

    def test_admin_creates_product_variants_and_uploaded_images(self):
        response = self.client.post('/admin/store/product/add/', self.payload())
        self.assertEqual(response.status_code, 302)
        product = Product.objects.get(name='Shoes')
        self.assertTrue(product.is_published)
        self.assertEqual(product.variants.count(), 2)
        self.assertEqual(product.images.count(), 2)
        self.assertTrue(product.images.first().image.storage.exists(
            product.images.first().image.name,
        ))

    def test_admin_rejects_duplicate_inline_combinations_and_skus(self):
        for field, value in (('size', ' 38 '), ('sku', ' shoe-0 ')):
            with self.subTest(field=field):
                data = self.payload()
                data[f'variants-1-{field}'] = value
                response = self.client.post('/admin/store/product/add/', data)
                self.assertEqual(response.status_code, 200)
                self.assertFalse(Product.objects.exists())
                formsets = response.context['inline_admin_formsets']
                self.assertTrue(formsets[0].formset.non_form_errors())

    def test_admin_rejects_negative_price_and_stock(self):
        for field in ('price', 'stock_qty'):
            data = self.payload()
            data[f'variants-0-{field}'] = '-1'
            response = self.client.post('/admin/store/product/add/', data)
            self.assertEqual(response.status_code, 200)
            self.assertFalse(Product.objects.exists())
            forms = response.context['inline_admin_formsets'][0].formset.forms
            self.assertIn(field, forms[0].errors)

    def test_admin_rejects_category_cycle(self):
        child = Category.objects.create(
            name='Child', slug='child', parent=self.category,
        )
        response = self.client.post(
            f'/admin/store/category/{self.category.pk}/change/',
            {'name': self.category.name, 'slug': self.category.slug,
             'parent': child.pk, '_save': 'Save'},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn('parent', response.context['adminform'].form.errors)
        self.category.refresh_from_db()
        self.assertIsNone(self.category.parent_id)

    def test_staff_without_model_permission_cannot_write(self):
        staff = get_user_model().objects.create_user('staff', is_staff=True)
        self.client.force_login(staff)
        self.assertEqual(self.client.post(
            '/admin/store/product/add/', self.payload(),
        ).status_code, 403)
