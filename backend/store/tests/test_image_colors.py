import tempfile
from io import BytesIO

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import RequestFactory, TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from store.models import Category, Product, ProductImage, ProductVariant


class ImageColorTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(name="T-Shirts", slug="t-shirts")
        cls.product = Product.objects.create(
            name="Basic",
            description="T-Shirt",
            category=cls.category,
            is_published=True,
        )
        for sku, size, color in (
            ("WHITE-S", "S", " White "),
            ("WHITE-M", "M", "WHITE"),
            ("BLACK-S", "S", "Black"),
            ("GREY-S", "S", "Grey"),
            ("BLUE-S", "S", "ТЁМНО  СИНИЙ"),
        ):
            ProductVariant.objects.create(
                product=cls.product,
                sku=sku,
                size=size,
                color=color,
                price=100,
                stock_qty=1,
            )

    def photo(self, color="", order=0):
        return ProductImage.objects.create(
            product=self.product,
            image="products/test.jpg",
            color=color,
            sort_order=order,
        )

    def test_blank_color_is_general(self):
        for color in ("", "  \t "):
            image = self.photo(color)
            image.refresh_from_db()
            self.assertEqual(image.color, "")

    def test_same_color_shared_between_sizes_and_multiple_images(self):
        images = [self.photo("White"), self.photo(" white ")]
        self.assertEqual([image.color for image in images], ["white", "white"])
        self.assertEqual(self.product.images.count(), 2)
        self.assertEqual(
            self.product.variants.filter(sku__startswith="WHITE").count(), 2
        )

    def test_color_normalization_matches_legacy_variant_text(self):
        image = self.photo("  тёмно\tсиний  ")
        self.assertEqual(image.color, "тёмно синий")

    def test_invalid_color_and_wrong_product_rejected(self):
        other = Product.objects.create(name="Other", category=self.category)
        ProductVariant.objects.create(
            product=other,
            sku="RED",
            color="Red",
            price=100,
        )
        for color in ("Red", "Missing", "x" * 81, None):
            with self.subTest(color=color), self.assertRaises(ValidationError):
                self.photo(color)
        image = self.photo("White")
        image.product = other
        with self.assertRaises(ValidationError):
            image.save()
        image.refresh_from_db()
        self.assertEqual(image.product_id, self.product.pk)

    def test_api_all_images_order_and_size_independent_keys(self):
        general = self.photo("", 0)
        white_back = self.photo("WHITE", 2)
        white_front = self.photo("white", 1)
        black = self.photo("Black", 3)
        with self.assertNumQueries(3):
            response = APIClient().get(f"/api/products/{self.product.pk}/")
        self.assertEqual(response.status_code, 200)
        data = response.data
        self.assertEqual(
            [p["id"] for p in data["images"]],
            [
                general.pk,
                white_front.pk,
                white_back.pk,
                black.pk,
            ],
        )
        self.assertEqual(
            [p["color"] for p in data["images"]],
            [
                "",
                "white",
                "white",
                "black",
            ],
        )
        keys = [
            v["color_key"] for v in data["variants"] if v["sku"].startswith("WHITE")
        ]
        self.assertEqual(keys, ["white", "white"])
        self.assertIn("image", data)
        self.assertIn("alt", data["images"][0])

    def test_api_supports_color_selection_and_general_fallback(self):
        general = self.photo()
        white = self.photo("white")
        black = self.photo("black")
        data = APIClient().get(f"/api/products/{self.product.pk}/").data
        images = data["images"]
        # Client contract: select locally from one response, without requests.
        for key, expected in (
            ("white", [white.pk]),
            ("black", [black.pk]),
            ("grey", [general.pk]),
            ("", [general.pk]),
        ):
            selected = [p for p in images if p["color"] == key]
            selected = selected or [p for p in images if not p["color"]]
            self.assertEqual([p["id"] for p in selected], expected)

    def test_no_general_fallback_is_empty(self):
        self.photo("white")
        data = APIClient().get(f"/api/products/{self.product.pk}/").data
        grey = [p for p in data["images"] if p["color"] == "grey"]
        fallback = grey or [p for p in data["images"] if not p["color"]]
        self.assertEqual(fallback, [])

    def test_list_contains_same_color_metadata_without_extra_queries(self):
        self.photo("white")
        with self.assertNumQueries(4):
            response = APIClient().get("/api/products/")
        self.assertEqual(response.data["results"][0]["images"][0]["color"], "white")
        self.assertEqual(
            response.data["results"][0]["variants"][0]["color_key"], "white"
        )

    def test_unsaved_product_color_validates_after_variants_exist(self):
        category = Category.objects.create(
            name="New",
            slug="new-category",
        )
        product = Product(name="New product", category=category)

        image = ProductImage(
            product=product,
            image="products/test.jpg",
            color="White",
        )

        image.clean()
        self.assertEqual(image.color, "white")

        product.save()
        image.product = product
        image.product_id = product.pk

        with self.assertRaises(ValidationError):
            image.save()

        ProductVariant.objects.create(
            product=product,
            sku="WHITE-TEST",
            size="M",
            color="White",
            price=100,
        )

        image.save()
        self.assertEqual(image.color, "white")


class ImageColorAdminTests(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        override = override_settings(MEDIA_ROOT=directory.name)
        override.enable()
        self.addCleanup(override.disable)
        self.user = get_user_model().objects.create_superuser(
            "admin",
            "admin@example.test",
            "test-password",
        )
        category = Category.objects.create(name="Tops", slug="tops")
        self.product = Product.objects.create(name="Top", category=category)
        for sku, size, color in (
            ("W-S", "S", "White"),
            ("W-M", "M", "WHITE"),
            ("B-S", "S", "Black"),
        ):
            ProductVariant.objects.create(
                product=self.product,
                sku=sku,
                size=size,
                color=color,
                price=1,
            )

    def formset(self, product, data=None, files=None):
        request = RequestFactory().get("/admin/store/product/")
        request.user = self.user
        product_admin = admin.site._registry[Product]
        inline = next(
            i
            for i in product_admin.get_inline_instances(request)
            if i.model is ProductImage
        )
        FormSet = inline.get_formset(request, product)
        return FormSet(instance=product, data=data, files=files, prefix="images")

    def test_choices_only_own_saved_colors_and_general(self):
        other = Product.objects.create(
            name="Other",
            category=self.product.category,
        )
        ProductVariant.objects.create(
            product=other,
            sku="R",
            color="Red",
            price=1,
        )
        choices = list(self.formset(self.product).empty_form.fields["color"].choices)
        self.assertEqual({value for value, _ in choices}, {"", "white", "black"})
        self.assertEqual(len(choices), 3)
        choices = list(self.formset(Product()).empty_form.fields["color"].choices)
        self.assertEqual([value for value, _ in choices], [""])

    def payload(self, colors):
        data = {
            "images-TOTAL_FORMS": str(len(colors)),
            "images-INITIAL_FORMS": "0",
            "images-MAX_NUM_FORMS": "1000",
        }
        files = {}
        for i, color in enumerate(colors):
            data.update(
                {
                    f"images-{i}-color": color,
                    f"images-{i}-sort_order": str(i),
                    f"images-{i}-alt": f"Photo {i}",
                }
            )
            content = BytesIO()
            Image.new("RGB", (2, 2), "white").save(content, format="PNG")
            files[f"images-{i}-image"] = SimpleUploadedFile(
                f"photo-{i}.png",
                content.getvalue(),
                content_type="image/png",
            )
        return data, files

    def test_inline_saves_multiple_white_black_and_general_photos(self):
        data, files = self.payload(["White", " white ", "black", "BLACK", ""])
        formset = self.formset(self.product, data, files)
        self.assertTrue(formset.is_valid(), formset.errors)
        formset.save()
        self.assertEqual(
            list(self.product.images.values_list("color", flat=True)),
            ["white", "white", "black", "black", ""],
        )

    def test_inline_rejects_unknown_color(self):
        data, files = self.payload(["red"])
        formset = self.formset(self.product, data, files)
        self.assertFalse(formset.is_valid())
        self.assertIn("color", formset.forms[0].errors)
        self.assertFalse(self.product.images.exists())

    def test_admin_rejects_removing_last_color_used_by_photos(self):
        ProductImage.objects.create(
            product=self.product,
            image="products/white.jpg",
            color="white",
        )
        request = RequestFactory().get("/admin/store/product/")
        request.user = self.user
        product_admin = admin.site._registry[Product]
        inline = next(
            i
            for i in product_admin.get_inline_instances(request)
            if i.model is ProductVariant
        )
        FormSet = inline.get_formset(request, self.product)
        variants = list(self.product.variants.all())
        data = {
            "variants-TOTAL_FORMS": str(len(variants)),
            "variants-INITIAL_FORMS": str(len(variants)),
        }
        for i, variant in enumerate(variants):
            data.update(
                {
                    f"variants-{i}-id": variant.pk,
                    f"variants-{i}-sku": variant.sku,
                    f"variants-{i}-size": variant.size,
                    f"variants-{i}-color": "Green",
                    f"variants-{i}-price": "1",
                    f"variants-{i}-stock_qty": "0",
                    f"variants-{i}-stock_at_load": variant.stock_qty,
                    f"variants-{i}-is_active": "on",
                }
            )
        # Remove White without creating duplicate size/color combinations.
        data["variants-2-color"] = "Black"
        formset = FormSet(instance=self.product, data=data, prefix="variants")
        self.assertFalse(formset.is_valid())
        self.assertTrue(formset.non_form_errors())

    def test_full_admin_change_saves_color_photos(self):
        self.client.force_login(self.user)
        data, files = self.payload(["white", "white", "black", "black", ""])
        variants = list(self.product.variants.all())
        data.update(
            {
                "name": self.product.name,
                "description": "T-Shirt",
                "category": self.product.category_id,
                "is_published": "on",
                "variants-TOTAL_FORMS": str(len(variants)),
                "variants-INITIAL_FORMS": str(len(variants)),
                "_save": "Save",
            }
        )
        for i, variant in enumerate(variants):
            data.update(
                {
                    f"variants-{i}-id": variant.pk,
                    f"variants-{i}-sku": variant.sku,
                    f"variants-{i}-size": variant.size,
                    f"variants-{i}-color": variant.color,
                    f"variants-{i}-price": "1",
                    f"variants-{i}-stock_qty": "0",
                    f"variants-{i}-stock_at_load": variant.stock_qty,
                    f"variants-{i}-is_active": "on",
                }
            )
        response = self.client.post(
            f"/admin/store/product/{self.product.pk}/change/",
            data | files,
        )
        self.assertEqual(response.status_code, 302)
        self.assertEqual(
            list(self.product.images.values_list("color", flat=True)),
            ["white", "white", "black", "black", ""],
        )
