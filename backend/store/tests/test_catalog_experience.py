from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from store.models import Category, Favorite, Product, ProductImage, ProductReview, ProductVariant, StorefrontBrand, StorefrontCollection, TelegramProfile


class CatalogExperienceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.parent = Category.objects.create(name="Parent", slug="parent")
        cls.women = Category.objects.create(name="Women", slug="women", parent=cls.parent)
        cls.men = Category.objects.create(name="Men", slug="men")
        cls.first = Product.objects.create(name="First", category=cls.women, audience="women", is_published=True)
        cls.second = Product.objects.create(name="Second", category=cls.men, audience="men", is_published=True)
        cls.shared = Product.objects.create(name="Shared", category=cls.women, is_published=True)
        ProductVariant.objects.create(product=cls.first, sku="FIRST", price=80, compare_at_price=100, stock_qty=1)
        ProductVariant.objects.create(product=cls.second, sku="SECOND", price=90, compare_at_price=200, stock_qty=1)
        ProductVariant.objects.create(product=cls.shared, sku="SHARED", price=50, stock_qty=1)
        cls.brand = StorefrontBrand.objects.create(audiences=["women", "men"])
        cls.owner = get_user_model().objects.create_user(username="catalog-owner")
        cls.other = get_user_model().objects.create_user(username="catalog-other")

    def test_audience_filter_includes_unclassified_products_and_category_ancestors(self):
        response = self.client.get("/api/products/?audience=women")
        self.assertEqual({item["id"] for item in response.json()["results"]}, {self.first.pk, self.shared.pk})
        categories = self.client.get("/api/catalog/options/?audience=women").json()["categories"]
        self.assertEqual({item["id"] for item in categories}, {self.parent.pk, self.women.pk})
        self.brand.audiences = ["women"]
        self.brand.save()
        self.assertEqual(self.client.get("/api/products/").json()["count"], 2)

    def test_catalog_options_localize_published_collections_with_empty_audience(self):
        self.brand.audiences = []
        self.brand.save()
        collection = StorefrontCollection.objects.create(
            name="На каждый день", name_uz="Har kuni", is_published=True,
        )
        for language, name in (("ru", "На каждый день"), ("uz", "Har kuni")):
            response = self.client.get(f"/api/catalog/options/?lang={language}&audience=")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["collections"], [{"id": collection.pk, "title": name}])
            self.assertEqual(len(response.json()["categories"]), 3)

    def test_multiple_categories_include_descendants_without_duplicate_products(self):
        response = self.client.get("/api/products/", {"categories": [self.parent.pk, self.women.pk, self.men.pk]})
        self.assertEqual(response.status_code, 200)
        self.assertCountEqual([item["id"] for item in response.json()["results"]], [self.first.pk, self.second.pk, self.shared.pk])

    def test_multiple_colors_and_sizes_match_the_same_active_variant(self):
        ProductVariant.objects.create(product=self.first, sku="RED-M", color="Red", size="M", price=80)
        ProductVariant.objects.create(product=self.first, sku="BLUE-S", color="Blue", size="S", price=80)
        ProductVariant.objects.create(product=self.second, sku="BLUE-M", color="Blue", size="M", price=90)
        ProductVariant.objects.create(product=self.second, sku="RED-L", color="Red", size="L", price=90)
        ProductVariant.objects.create(
            product=self.first, sku="GREEN-L", color="Green", size="L", price=80, is_active=False,
        )

        response = self.client.get("/api/products/?colors=BLUE&colors=green&sizes=m&sizes=l")

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.json()["results"]], [self.second.pk])
        self.assertEqual(response.json()["results"][0]["audience"], "men")

    def test_highest_real_discount_sorts_before_pagination(self):
        response = self.client.get("/api/products/?ordering=-discount")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.json()["results"]], [self.second.pk, self.first.pk, self.shared.pk])
        self.assertFalse(self.client.get("/api/catalog/options/").json()["popularity"])

    def test_favorites_require_csrf_are_idempotent_and_belong_to_the_current_account(self):
        client = APIClient(enforce_csrf_checks=True)
        item = f"/api/favorites/{self.first.pk}/"
        self.assertEqual(client.get("/api/favorites/").status_code, 403)
        client.force_login(self.owner)
        self.assertEqual(client.put(item, {}, format="json").status_code, 403)
        csrf = client.get("/api/auth/session/").json()["csrf"]
        for _ in range(2):
            self.assertEqual(client.put(item, {}, format="json", HTTP_X_CSRFTOKEN=csrf).status_code, 200)
        self.assertEqual(Favorite.objects.count(), 1)
        client.logout()
        client.force_login(self.other)
        csrf = client.get("/api/auth/session/").json()["csrf"]
        self.assertEqual(client.get("/api/favorites/").json(), [])
        self.assertEqual(client.delete(item, HTTP_X_CSRFTOKEN=csrf).status_code, 200)
        self.assertEqual(Favorite.objects.count(), 1)
        client.logout()
        client.force_login(self.owner)
        self.assertEqual([entry["id"] for entry in client.get("/api/favorites/").json()], [self.first.pk])
        self.first.is_published = False
        self.first.save()
        self.assertEqual(client.get("/api/favorites/").json(), [])
        csrf = client.get("/api/auth/session/").json()["csrf"]
        self.assertEqual(client.put(item, {}, format="json", HTTP_X_CSRFTOKEN=csrf).status_code, 404)
        for _ in range(2):
            self.assertEqual(client.delete(item, HTTP_X_CSRFTOKEN=csrf).status_code, 200)
        self.assertFalse(Favorite.objects.exists())


    def test_welcome_is_idempotent_and_scoped_to_the_authenticated_account(self):
        first = TelegramProfile.objects.create(user=self.owner, telegram_id=123)
        second = TelegramProfile.objects.create(user=self.other, telegram_id=456)
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.owner)
        self.assertEqual(client.post("/api/auth/welcome/").status_code, 403)
        state = client.get("/api/auth/session/").json()
        self.assertFalse(state["welcome_completed"])
        for _ in range(2):
            self.assertEqual(client.post("/api/auth/welcome/", HTTP_X_CSRFTOKEN=state["csrf"]).status_code, 200)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertTrue(first.welcome_completed)
        self.assertFalse(second.welcome_completed)
        client.logout()
        client.force_login(self.owner)
        self.assertTrue(client.get("/api/auth/session/").json()["welcome_completed"])

    def test_navigation_uses_assortment_photos_and_keeps_rating_filters_in_scope(self):
        ProductImage.objects.create(product=self.first, image="products/example.jpg")
        ProductReview.objects.create(product=self.first, customer=self.owner, rating=5, status="published")
        ProductReview.objects.create(product=self.shared, customer=self.other, rating=5)
        response = self.client.get("/api/catalog/options/?audience=women").json()
        parent = next(category for category in response["categories"] if category["id"] == self.parent.pk)
        self.assertTrue(parent["image"].endswith("/products/example.jpg"))
        self.assertTrue(response["audiences"]["women"].endswith("/products/example.jpg"))
        self.assertNotIn(self.men.pk, [category["id"] for category in response["categories"]])
        products = self.client.get(f"/api/products/?audience=women&category={self.parent.pk}&min_rating=4").json()
        self.assertEqual([product["id"] for product in products["results"]], [self.first.pk])
