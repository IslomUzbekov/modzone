from io import StringIO
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db.models import F
from django.test import TestCase
from rest_framework.test import APIClient

from store.models import (
    Category, Product, ProductImage, ProductVariant, Promotion,
    StorefrontBrand, StorefrontCollection, TelegramProfile,
)


class SeedDemoCatalogTests(TestCase):
    def test_refuses_regular_settings_even_for_dry_run(self):
        with self.assertRaisesRegex(CommandError, "approved demo"):
            call_command("seed_demo_catalog", dry_run=True)
        self.assertFalse(Product.objects.exists())

    def test_dry_run_import_and_repeat_preserve_existing_records(self):
        seller_category = Category.objects.create(name="Existing", slug="seller-category")
        seller = Product.objects.create(name="Existing item", category=seller_category)
        seller_variant = ProductVariant.objects.create(product=seller, sku="SELLER-1", price=125000)
        StorefrontBrand.objects.create(name="Existing brand")
        with TemporaryDirectory() as media:
            with self.settings(MEDIA_ROOT=media), patch(
                "store.management.commands.seed_demo_catalog.require_demo_target",
            ):
                output = StringIO()
                call_command("seed_demo_catalog", dry_run=True, stdout=output)
                self.assertIn("90 products", output.getvalue())
                self.assertEqual(Product.objects.count(), 1)
                self.assertFalse(ProductImage.objects.exists())
                call_command("seed_demo_catalog", stdout=StringIO())
                counts = tuple(model.objects.count() for model in (
                    Category, Product, ProductVariant, ProductImage, Promotion, StorefrontCollection,
                ))
                featured = Product.objects.get(name="Футболка прямого кроя")
                variant = featured.variants.first()
                variant.stock_qty = 1
                variant.save()
                call_command("seed_demo_catalog", stdout=StringIO())
                self.assertEqual(counts, tuple(model.objects.count() for model in (
                    Category, Product, ProductVariant, ProductImage, Promotion, StorefrontCollection,
                )))
                variant.refresh_from_db()
                self.assertEqual(variant.stock_qty, 1)
                self.assertEqual(StorefrontBrand.objects.get().name, "Existing brand")
                seller_variant.refresh_from_db()
                self.assertEqual(seller_variant.price, 125000)
                self.assertTrue(Category.objects.filter(parent__isnull=False).exists())
                self.assertEqual(Product.objects.count(), 91)
                self.assertGreaterEqual(ProductVariant.objects.count(), 350)
                variants = ProductVariant.objects.filter(sku__startswith="MZ19B-")
                self.assertEqual(variants.count(), variants.values("sku").distinct().count())
                self.assertFalse(variants.filter(price__lte=0).exists())
                self.assertFalse(variants.filter(compare_at_price__lte=F("price")).exists())
                self.assertTrue(variants.filter(compare_at_price__isnull=False).exists())
                self.assertFalse(Product.objects.filter(is_published=True, images__isnull=True).exists())
                self.assertTrue(ProductImage.objects.exists())
                for image in ProductImage.objects.select_related("product"):
                    self.assertTrue(image.image.storage.exists(image.image.name))
                    if image.color:
                        self.assertTrue(image.product.variants.filter(color__iexact=image.color).exists())
                self.assertTrue(StorefrontCollection.objects.exists())
                self.assertFalse(StorefrontCollection.objects.filter(products__isnull=True).exists())

                buyer = User.objects.create_user("seed-checkout-fixture")
                TelegramProfile.objects.create(user=buyer, telegram_id=100001)
                client = APIClient(enforce_csrf_checks=True)
                client.force_login(buyer)
                csrf = client.get("/api/auth/session/").json()["csrf"]
                other = ProductVariant.objects.get(sku="MZ19B-SHIRT-01-01")
                expected = variant.price + other.price
                response = client.post("/api/orders/", {
                    "customer_name": "Fixture Buyer", "phone": "+998901234567",
                    "fulfillment": "pickup", "payment_method": "cash",
                    "expected_subtotal": str(expected), "expected_delivery_fee": "0.00",
                    "items": [
                        {"variant_id": variant.pk, "quantity": 1},
                        {"variant_id": other.pk, "quantity": 1},
                    ],
                }, format="json", HTTP_IDEMPOTENCY_KEY=str(uuid4()), HTTP_X_CSRFTOKEN=csrf)
                self.assertEqual(response.status_code, 201, response.data)
                self.assertEqual(response.json()["total"], f"{expected:.2f}")
                self.assertEqual(len(response.json()["items"]), 2)
                variant.refresh_from_db()
                self.assertEqual(variant.stock_qty, 0)

    def test_reserved_sku_conflict_rolls_back_import(self):
        category = Category.objects.create(name="Seller", slug="seller")
        product = Product.objects.create(name="Seller item", category=category)
        variant = ProductVariant.objects.create(product=product, sku="MZ19B-TEE-01-01", price=10000)
        with patch("store.management.commands.seed_demo_catalog.require_demo_target"):
            with self.assertRaisesRegex(CommandError, "MZ19B-TEE-01"):
                call_command("seed_demo_catalog", stdout=StringIO())
        self.assertEqual(Product.objects.count(), 1)
        variant.refresh_from_db()
        self.assertEqual(variant.product_id, product.pk)
        self.assertEqual(Category.objects.count(), 1)
