from decimal import Decimal

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APITestCase

from store.models import Cart, Category, Order, Product


class CatalogTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.staff = get_user_model().objects.create_user('staff', is_staff=True)
        cls.buyer = get_user_model().objects.create_user('buyer')
        cls.category = Category.objects.create(name='Shoes', slug='shoes')
        cls.product = Product.objects.create(
            name='Boots', description='Test', price=Decimal('120.50'),
            category=cls.category, stock=3,
        )

    def paths(self):
        return ['/api/categories/', f'/api/categories/{self.category.pk}/',
                '/api/products/', f'/api/products/{self.product.pk}/']

    def test_staff_can_read_catalog_and_decimal_contract(self):
        self.client.force_authenticate(self.staff)
        for path in self.paths():
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 200)
        data = self.client.get('/api/products/').data
        self.assertEqual(data['count'], 1)
        self.assertEqual(data['results'][0]['price'], '120.50')
        self.assertEqual(data['results'][0]['category'], self.category.pk)

    def test_anonymous_and_buyer_cannot_read_before_telegram_auth(self):
        for user in (None, self.buyer):
            self.client.force_authenticate(user)
            for path in self.paths():
                with self.subTest(user=user, path=path):
                    self.assertEqual(self.client.get(path).status_code, 403)

    def test_no_api_writes_for_any_role(self):
        for user in (None, self.buyer, self.staff):
            self.client.force_authenticate(user)
            for path in self.paths():
                for method in ('post', 'put', 'patch', 'delete'):
                    with self.subTest(user=user, path=path, method=method):
                        response = getattr(self.client, method)(path, {'name': 'Changed'}, format='json')
                        self.assertEqual(response.status_code, 405 if user == self.staff else 403)
        self.assertEqual(Category.objects.count(), 1)
        self.assertEqual(Product.objects.count(), 1)
        self.product.refresh_from_db()
        self.category.refresh_from_db()
        self.assertEqual(self.product.name, 'Boots')
        self.assertEqual(self.category.name, 'Shoes')

    def test_missing_objects_return_404(self):
        self.client.force_authenticate(self.staff)
        for kind in ('products', 'categories'):
            self.assertEqual(self.client.get(f'/api/{kind}/999999/').status_code, 404)

    def test_session_login_and_disabled_staff(self):
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get('/api/products/').status_code, 200)
        self.staff.is_active = False
        self.staff.save(update_fields=['is_active'])
        self.assertEqual(self.client.get('/api/products/').status_code, 403)

    def test_checkout_and_old_mutation_routes_are_absent(self):
        self.client.force_authenticate(self.staff)
        for path in ('/api/orders/', '/api/cart/', '/api/checkout/', '/api/admin/products/'):
            self.assertEqual(self.client.post(path, {}, format='json').status_code, 404)


class FoundationTests(TestCase):
    def test_standard_user_and_historical_relationships(self):
        self.assertEqual(get_user_model()._meta.label, 'auth.User')
        for model in (Cart, Order):
            self.assertIs(model._meta.get_field('user').remote_field.model, get_user_model())

    def test_only_catalog_models_exposed_in_admin(self):
        self.assertTrue(admin.site.is_registered(Category))
        self.assertTrue(admin.site.is_registered(Product))
        self.assertFalse(admin.site.is_registered(Cart))
        self.assertFalse(admin.site.is_registered(Order))
