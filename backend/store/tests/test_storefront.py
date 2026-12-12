from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from store.models import (
    Category, Order, OrderItem, Product, ProductImage, ProductVariant, Promotion,
    StorefrontBrand, StorefrontCollection, StoreSettings, TelegramProfile,
)


class StorefrontTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(name="Одежда", name_uz="Kiyim", slug="clothing")
        cls.product = Product.objects.create(
            name="Рубашка", name_uz="Ko‘ylak", category=cls.category, is_published=True,
        )
        cls.discount = ProductVariant.objects.create(
            product=cls.product, size="M", color="White", sku="SHIRT-M", price=Decimal("80.00"),
            compare_at_price=Decimal("100.00"), stock_qty=3,
        )
        ProductVariant.objects.create(
            product=cls.product, size="L", color="Black", sku="SHIRT-L", price=70, stock_qty=0,
        )
        cls.hidden = Product.objects.create(name="Скрыто", category=cls.category)
        ProductVariant.objects.create(product=cls.hidden, sku="HIDDEN", color="private", price=1, stock_qty=7)
        cls.sold_out = Product.objects.create(name="Распродано", category=cls.category, is_published=True)
        ProductVariant.objects.create(product=cls.sold_out, sku="OUT", color="Green", price=5, stock_qty=0)
        ProductImage.objects.create(product=cls.product, image="products/shirt.jpg")

    def setUp(self):
        self.client = APIClient()

    def test_theme_defaults_to_essential_and_persists_seller_selection(self):
        from store.admin import StorefrontBrandForm

        self.assertEqual(self.client.get("/api/storefront/").json()["brand"]["theme_id"], "essential")
        brand = StorefrontBrand.objects.create(name="Theme fixture")
        fields = {"name": brand.name, "theme_id": "urban", "show_new": True, "show_deals": True}
        form = StorefrontBrandForm(fields, instance=brand)
        self.assertTrue(form.is_valid(), form.errors)
        form.save()
        brand.refresh_from_db()
        self.assertEqual(brand.theme_id, "urban")
        self.assertEqual(self.client.get("/api/storefront/?lang=uz").json()["brand"]["theme_id"], "urban")
        self.assertFalse(StorefrontBrandForm({**fields, "theme_id": "custom"}, instance=brand).is_valid())
        with self.assertRaises(IntegrityError), transaction.atomic():
            StorefrontBrand.objects.filter(pk=brand.pk).update(theme_id="custom")

    def test_promotions_brand_and_collection_visibility(self):
        StorefrontBrand.objects.create(name="Fixture", tagline="RU", tagline_uz="UZ", show_new=False)
        now = timezone.now()
        visible = Promotion.objects.create(
            name="Предложение", name_uz="Taklif", is_published=True, image="storefront/promotions/test.jpg",
            starts_at=now - timedelta(days=1), ends_at=now + timedelta(days=1), link=f"/product/{self.product.pk}",
        )
        for flags in ({"is_published": False}, {"starts_at": now + timedelta(days=1)}, {"ends_at": now}):
            Promotion.objects.create(
                name="Hidden", image="storefront/promotions/test.jpg", **{"is_published": True, **flags},
            )
        invalid = Promotion.objects.create(
            name="Из архива", image="storefront/promotions/test.jpg", is_published=True,
            link=f"/product/{self.hidden.pk}", sort_order=1,
        )
        saved = StorefrontCollection.objects.create(name="Выбор", name_uz="Tanlov", is_published=True, kind="featured")
        saved.products.set([self.product, self.hidden, self.sold_out])
        private = StorefrontCollection.objects.create(name="Private")
        private.products.add(self.product)
        not_on_home = StorefrontCollection.objects.create(name="Index only", is_published=True, show_home=False)
        not_on_home.products.add(self.product)
        response = self.client.get("/api/storefront/?lang=uz")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["brand"]["name"], "Fixture")
        self.assertEqual(data["brand"]["tagline"], "UZ")
        self.assertEqual([(p["id"], p["link"]) for p in data["promotions"]],
                         [(visible.pk, f"/product/{self.product.pk}"), (invalid.pk, "")])
        self.assertEqual(data["promotions"][0]["title"], "Taklif")
        self.assertEqual(data["categories"][0]["name"], "Kiyim")
        self.assertTrue(data["categories"][0]["image"].endswith("/products/shirt.jpg"))
        self.assertEqual([(c["title"], len(c["products"])) for c in data["collections"]], [("Tanlov", 1)])
        self.assertEqual([section["kind"] for section in data["sections"]], ["deals"])
        self.assertEqual(self.client.get(f"/api/products/?collection={private.pk}").json()["count"], 0)
        self.assertEqual(self.client.get(f"/api/products/?collection={not_on_home.pk}").json()["count"], 1)
        self.assertEqual(self.client.post("/api/storefront/", {"name": "other"}).status_code, 405)
        self.assertEqual(self.client.get("/admin/store/storefrontbrand/").status_code, 302)

    def test_content_and_discount_validation(self):
        invalid = Promotion(name="Link", image="test.jpg", link="//external.test/catalog")
        with self.assertRaises(ValidationError):
            invalid.full_clean()
        self.discount.compare_at_price = self.discount.price
        with self.assertRaises(ValidationError):
            self.discount.save()
        with self.assertRaises(IntegrityError), transaction.atomic():
            ProductVariant.objects.filter(pk=self.discount.pk).update(compare_at_price=1)

    def test_category_filter_includes_public_products_in_descendants(self):
        child = Category.objects.create(name="Shirts", slug="shirts", parent=self.category)
        leaf = Category.objects.create(name="T-shirts", slug="t-shirts", parent=child)
        striped = Product.objects.create(name="Stripe tee", category=leaf, is_published=True)
        Product.objects.create(name="Private tee", category=leaf)
        ProductVariant.objects.create(product=striped, sku="STRIPE-TEE", price=100, stock_qty=2)
        results = self.client.get(f"/api/products/?category={self.category.pk}").json()["results"]
        self.assertEqual({item["id"] for item in results}, {self.product.pk, self.sold_out.pk, striped.pk})
        for category in (child, leaf):
            results = self.client.get(f"/api/products/?category={category.pk}").json()["results"]
            self.assertEqual([item["id"] for item in results], [striped.pk])
        self.assertEqual(self.client.get(f"/api/products/?category={child.pk}&search=Stripe").json()["count"], 1)

    def test_filters_match_same_variant_and_search_before_pagination(self):
        for n in range(21):
            item = Product.objects.create(name=f"Fixture {n}", category=self.category, is_published=True)
            ProductVariant.objects.create(product=item, sku=f"ITEM-{n}", size="S", color="Red", price=n+10, stock_qty=1)
        listing = self.client.get("/api/products/?color=White&size=M&min_price=79&max_price=81&availability=in_stock").json()
        self.assertEqual([p["id"] for p in listing["results"]], [self.product.pk])
        item = listing["results"][0]
        self.assertEqual((item["price"], item["compare_at_price"], item["discount_percent"]), ("80.00", "100.00", 20))
        self.assertEqual(len(item["variants"]), 1)
        self.assertEqual(self.client.get("/api/products/?color=White&size=L").json()["count"], 0)
        self.assertEqual(self.client.get("/api/products/?search=Fixture%2020").json()["count"], 1)
        self.assertEqual(self.client.get("/api/products/?search=Ko%E2%80%98ylak").json()["count"], 1)
        sorted_data = self.client.get("/api/products/?ordering=-price").json()
        self.assertEqual(sorted_data["results"][0]["id"], self.product.pk)
        self.assertIsNotNone(sorted_data["next"])
        self.assertEqual(self.client.get("/api/products/?min_price=90&max_price=20").status_code, 400)
        options = self.client.get("/api/catalog/options/").json()
        self.assertNotIn("private", [option["value"] for option in options["colors"]])
        self.assertEqual(self.client.get("/api/products/?availability=out_of_stock").json()["count"], 1)

    def test_bestsellers_count_delivered_orders_only_and_checkout_uses_selling_price(self):
        buyer = User.objects.create_user("fixture")
        TelegramProfile.objects.create(user=buyer, telegram_id=113558)
        StoreSettings.objects.create(pickup_enabled=True, pickup_details="Fixture pickup")
        self.client.force_login(buyer)
        response = self.client.post("/api/orders/", {
            "customer_name": "Fixture", "phone": "+998901234567", "fulfillment": "pickup",
            "payment_method": "cash", "expected_subtotal": "80.00", "expected_delivery_fee": "0.00",
            "items": [{"variant_id": self.discount.pk, "quantity": 1}],
        }, format="json", HTTP_IDEMPOTENCY_KEY=str(uuid4()))
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["total"], "80.00")
        order = Order.objects.get()
        self.assertEqual(order.items.get().price, Decimal("80.00"))
        other = Product.objects.create(name="Other", category=self.category, is_published=True)
        ProductVariant.objects.create(product=other, sku="OTHER", stock_qty=3, price=100)
        cancelled = Order.objects.create(user=buyer, idempotency_key=uuid4(), status=Order.Status.CANCELLED)
        OrderItem.objects.create(order=cancelled, product=other, quantity=100, price=100)
        self.assertNotIn("best", [section["kind"] for section in self.client.get("/api/storefront/").json()["sections"]])
        Order.objects.filter(pk=order.pk).update(status=Order.Status.DELIVERED)
        best = next(section for section in self.client.get("/api/storefront/").json()["sections"] if section["kind"] == "best")
        self.assertEqual([item["id"] for item in best["products"]], [self.product.pk])
        self.assertNotIn("units_sold", best["products"][0])
