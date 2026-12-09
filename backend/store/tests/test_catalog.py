from decimal import Decimal

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from rest_framework.test import APITestCase

from store.models import (
    Cart, Category, Order, Product, ProductImage, ProductVariant,
)


class ModelTests(TestCase):
    def setUp(self):
        self.root = Category.objects.create(name='Root', slug='root')
        self.child = Category.objects.create(
            name='Child', slug='child', parent=self.root,
        )
        self.product = Product.objects.create(
            name='Bag', description='Bag', category=self.child,
        )

    def test_arbitrary_nested_categories(self):
        leaf = Category.objects.create(
            name='Custom', slug='custom', parent=self.child,
        )
        self.assertEqual(leaf.parent.parent, self.root)

    def test_self_and_indirect_cycles_rejected(self):
        for parent in (self.root, self.child):
            self.root.parent = parent
            with self.assertRaises(ValidationError):
                self.root.save()
        self.root.refresh_from_db()
        self.assertIsNone(self.root.parent_id)

    def test_accessory_and_normalized_variants(self):
        variant = ProductVariant.objects.create(
            product=self.product, sku=' bag-1 ', price='0', stock_qty=0,
        )
        self.assertEqual(variant.sku, 'BAG-1')
        self.assertEqual((variant.size, variant.color), ('', ''))
        with self.assertRaises(ValidationError):
            ProductVariant.objects.create(
                product=self.product, sku='bag-2', price=10,
            )

    def test_sku_and_combination_validation(self):
        ProductVariant.objects.create(
            product=self.product, sku='ONE', size=' M ', color=' Blue ',
            price=10, stock_qty=3,
        )
        for kwargs in (
            {'sku': 'one', 'size': 'L', 'color': 'red'},
            {'sku': 'TWO', 'size': 'm', 'color': 'blue'},
            {'sku': '   ', 'size': 'S'},
            {'sku': 'THREE', 'price': -1},
            {'sku': 'FOUR', 'stock_qty': -1},
        ):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValidationError):
                ProductVariant.objects.create(
                    product=self.product, **({'price': 10} | kwargs),
                )

    def test_database_constraints_cannot_be_bypassed(self):
        ProductVariant.objects.create(
            product=self.product, sku='ONE', size='M', price=10,
        )
        for kwargs in (
            {'sku': ' one ', 'size': 'L'},
            {'sku': 'TWO', 'size': ' m '},
            {'sku': 'NEG', 'size': 'S', 'price': -1},
            {'sku': 'STOCK', 'size': 'S', 'stock_qty': -1},
            {'sku': ' ', 'size': 'S'},
        ):
            with self.subTest(kwargs=kwargs):
                with self.assertRaises(IntegrityError), transaction.atomic():
                    ProductVariant.objects.bulk_create([
                        ProductVariant(
                            product=self.product,
                            **({'price': 10} | kwargs),
                        ),
                    ])

    def test_combination_can_exist_on_another_product(self):
        other = Product.objects.create(name='Other', category=self.root)
        for product, sku in ((self.product, 'A'), (other, 'B')):
            ProductVariant.objects.create(product=product, sku=sku, price=1)
        self.assertEqual(ProductVariant.objects.count(), 2)


class CatalogTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.staff = get_user_model().objects.create_user('staff', is_staff=True)
        cls.buyer = get_user_model().objects.create_user('buyer')
        cls.category = Category.objects.create(name='Shoes', slug='shoes')
        cls.product = Product.objects.create(
            name='Boots', description='Test', price=999, stock=999,
            category=cls.category, is_published=True,
        )
        cls.variant = ProductVariant.objects.create(
            product=cls.product, sku='BOOT', size='38', price='120.50',
            stock_qty=3,
        )
        ProductVariant.objects.create(
            product=cls.product, sku='PRIVATE', size='39', price=1,
            stock_qty=900, is_active=False,
        )
        cls.hidden = Product.objects.create(
            name='Hidden', category=cls.category, price=77,
        )
        ProductImage.objects.create(
            product=cls.product, image='products/back.jpg', sort_order=2,
        )
        ProductImage.objects.create(
            product=cls.product, image='products/front.jpg', sort_order=1,
            alt='Front',
        )

    def paths(self):
        return ['/api/categories/', f'/api/categories/{self.category.pk}/',
                '/api/products/', f'/api/products/{self.product.pk}/']

    def test_public_contract_excludes_hidden_data(self):
        for path in self.paths():
            self.assertEqual(self.client.get(path).status_code, 200)
        data = self.client.get('/api/products/').data
        self.assertEqual(data['count'], 1)
        item = data['results'][0]
        self.assertEqual(item['price'], '120.50')
        self.assertEqual(item['stock'], 3)
        self.assertEqual(item['currency'], 'UZS')
        self.assertEqual(item['category'], self.category.pk)
        self.assertEqual(len(item['variants']), 1)
        self.assertEqual(set(item['variants'][0]), {
            'id', 'sku', 'size', 'color', 'color_key', 'price', 'stock_qty',
        })
        self.assertNotIn('is_published', item)
        self.assertEqual(len(item['images']), 2)
        self.assertEqual(item['images'][0]['alt'], 'Front')
        self.assertTrue(item['image'].endswith('/products/front.jpg'))

    def test_hidden_detail_is_404_even_for_staff(self):
        for user in (None, self.buyer, self.staff):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(
                f'/api/products/{self.hidden.pk}/',
            ).status_code, 404)

    def test_inactive_variants_do_not_supply_legacy_price_or_stock(self):
        self.variant.is_active = False
        self.variant.save()
        data = self.client.get(f'/api/products/{self.product.pk}/').data
        self.assertEqual(data['variants'], [])
        self.assertIsNone(data['price'])
        self.assertEqual(data['stock'], 0)

    def test_filter_search_and_invalid_category(self):
        other = Category.objects.create(name='Other', slug='other')
        for query, expected in (
            (f'category={self.category.pk}&search=boo', 1),
            (f'category={other.pk}', 0), ('search=Hidden', 0),
        ):
            response = self.client.get('/api/products/?' + query)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['count'], expected)
        self.assertEqual(self.client.get(
            '/api/products/?category=oops',
        ).status_code, 400)

    def test_pagination_and_bounded_queries(self):
        Product.objects.bulk_create([
            Product(name=f'Product {i}', category=self.category,
                    is_published=True) for i in range(21)
        ])
        with self.assertNumQueries(4):
            response = self.client.get('/api/products/')
        self.assertEqual(len(response.data['results']), 20)
        self.assertEqual(response.data['count'], 22)
        self.assertEqual(len(self.client.get(
            '/api/products/?page=2',
        ).data['results']), 2)

    def test_no_api_writes_for_any_role(self):
        for user in (None, self.buyer, self.staff):
            self.client.force_authenticate(user)
            for path in self.paths():
                for method in ('post', 'put', 'patch', 'delete'):
                    with self.subTest(user=user, path=path, method=method):
                        response = getattr(self.client, method)(
                            path, {'name': 'Changed'}, format='json',
                        )
                        self.assertEqual(response.status_code, 405)
        self.assertEqual(Product.objects.count(), 2)
        self.product.refresh_from_db()
        self.assertEqual(self.product.name, 'Boots')

    def test_sales_routes_stay_absent(self):
        for path in ('orders', 'cart', 'checkout', 'admin/products'):
            self.assertEqual(self.client.post(
                f'/api/{path}/', {}, format='json',
            ).status_code, 404)


class FoundationTests(TestCase):
    def test_standard_user_and_sales_not_exposed(self):
        self.assertEqual(get_user_model()._meta.label, 'auth.User')
        for model in (Cart, Order):
            self.assertIs(
                model._meta.get_field('user').remote_field.model,
                get_user_model(),
            )
            self.assertFalse(admin.site.is_registered(model))
        for model in (Category, Product):
            self.assertTrue(admin.site.is_registered(model))
