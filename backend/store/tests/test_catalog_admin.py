import tempfile
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image

from store.models import Category, Product


class CatalogAdminTests(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        override = override_settings(MEDIA_ROOT=directory.name)
        override.enable()
        self.addCleanup(override.disable)
        self.admin = get_user_model().objects.create_superuser(
            "admin",
            "admin@example.test",
            "test-password",
        )
        self.client.force_login(self.admin)
        self.category = Category.objects.create(name="Accessories", slug="acc")

    def payload(self):
        data = {
            "name": "Shoes",
            "description": "Description",
            "category": str(self.category.pk),
            "is_published": "on",
            "variants-TOTAL_FORMS": "2",
            "variants-INITIAL_FORMS": "0",
            "variants-MIN_NUM_FORMS": "0",
            "variants-MAX_NUM_FORMS": "1000",
            "images-TOTAL_FORMS": "2",
            "images-INITIAL_FORMS": "0",
            "images-MIN_NUM_FORMS": "0",
            "images-MAX_NUM_FORMS": "1000",
            "_save": "Save",
        }
        for i in range(2):
            data.update(
                {
                    f"variants-{i}-sku": f"SHOE-{i}",
                    f"variants-{i}-size": str(38 + i),
                    f"variants-{i}-color": "Blue",
                    f"variants-{i}-price": "125000.00",
                    f"variants-{i}-stock_qty": "3",
                    f"variants-{i}-is_active": "on",
                    f"images-{i}-sort_order": str(i),
                    f"images-{i}-alt": f"Photo {i}",
                }
            )
            image = BytesIO()
            Image.new("RGB", (2, 2), "blue").save(image, format="PNG")
            data[f"images-{i}-image"] = SimpleUploadedFile(
                f"photo-{i}.png",
                image.getvalue(),
                content_type="image/png",
            )
        return data

    def test_admin_creates_product_variants_and_uploaded_images(self):
        response = self.client.post("/admin/store/product/add/", self.payload())
        self.assertEqual(response.status_code, 302)
        product = Product.objects.get(name="Shoes")
        self.assertTrue(product.is_published)
        self.assertEqual(product.variants.count(), 2)
        self.assertEqual(product.images.count(), 2)
        self.assertTrue(
            product.images.first().image.storage.exists(
                product.images.first().image.name,
            )
        )

    def test_admin_rejects_duplicate_inline_combinations_and_skus(self):
        for field, value in (("size", " 38 "), ("sku", " shoe-0 ")):
            with self.subTest(field=field):
                data = self.payload()
                data[f"variants-1-{field}"] = value
                response = self.client.post("/admin/store/product/add/", data)
                self.assertEqual(response.status_code, 200)
                self.assertFalse(Product.objects.exists())
                formsets = response.context["inline_admin_formsets"]
                self.assertTrue(formsets[0].formset.non_form_errors())

    def test_admin_rejects_negative_price_and_stock(self):
        for field in ("price", "stock_qty"):
            data = self.payload()
            data[f"variants-0-{field}"] = "-1"
            response = self.client.post("/admin/store/product/add/", data)
            self.assertEqual(response.status_code, 200)
            self.assertFalse(Product.objects.exists())
            forms = response.context["inline_admin_formsets"][0].formset.forms
            self.assertIn(field, forms[0].errors)

    def test_admin_rejects_category_cycle(self):
        child = Category.objects.create(
            name="Child",
            slug="child",
            parent=self.category,
        )
        response = self.client.post(
            f"/admin/store/category/{self.category.pk}/change/",
            {
                "name": self.category.name,
                "slug": self.category.slug,
                "parent": child.pk,
                "_save": "Save",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("parent", response.context["adminform"].form.errors)
        self.category.refresh_from_db()
        self.assertIsNone(self.category.parent_id)

    def test_staff_without_model_permission_cannot_write(self):
        staff = get_user_model().objects.create_user("staff", is_staff=True)
        self.client.force_login(staff)
        self.assertEqual(
            self.client.post(
                "/admin/store/product/add/",
                self.payload(),
            ).status_code,
            403,
        )

    def test_admin_generates_two_unique_skus(self):
        data = self.payload()
        data["is_published"] = ""
        data["variants-0-sku"] = ""
        data["variants-1-sku"] = ""

        response = self.client.post(
            "/admin/store/product/add/",
            data,
        )

        self.assertEqual(response.status_code, 302)

        product = Product.objects.get(name="Shoes")
        variants = list(product.variants.order_by("pk"))

        self.assertEqual(len(variants), 2)
        self.assertTrue(all(v.sku.startswith("MZ-") for v in variants))
        self.assertNotEqual(variants[0].sku, variants[1].sku)

        original_sku = variants[0].sku
        variants[0].stock_qty = 10
        variants[0].save()
        variants[0].refresh_from_db()

        self.assertEqual(variants[0].sku, original_sku)

    def test_new_product_with_generated_skus_and_color_photos(self):
        data = self.payload()
        data["variants-0-sku"] = ""
        data["variants-1-sku"] = ""
        data["variants-0-color"] = "White"
        data["variants-1-color"] = "Black"
        data["images-0-color"] = "white"
        data["images-1-color"] = "black"

        response = self.client.post(
            "/admin/store/product/add/",
            data,
        )

        if response.status_code != 302:
            print(response.context["adminform"].form.errors)

            for inline in response.context["inline_admin_formsets"]:
                print(f"\nINLINE: {inline.formset.prefix}")
                print("Form errors:", inline.formset.errors)
                print("Non-form errors:", inline.formset.non_form_errors())

        self.assertEqual(response.status_code, 302)

        product = Product.objects.get(name="Shoes")
        variants = list(product.variants.order_by("pk"))

        self.assertEqual(len(variants), 2)
        self.assertEqual(len({v.sku for v in variants}), 2)
        self.assertTrue(all(v.sku.startswith("MZ-") for v in variants))

        self.assertEqual(
            set(product.images.values_list("color", flat=True)),
            {"white", "black"},
        )

    def test_new_product_rejects_unknown_photo_color(self):
        data = self.payload()
        data["variants-0-color"] = "White"
        data["variants-1-color"] = "Black"
        data["images-0-color"] = "red"

        response = self.client.post(
            "/admin/store/product/add/",
            data,
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(
            Product.objects.filter(
                name="Shoes",
            ).exists()
        )
