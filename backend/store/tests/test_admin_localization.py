from django.conf import settings
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import translation

from store.admin import ProductImageInline, ProductVariantInline
from store.models import Category, Product


class AdminLocalizationTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_superuser(
            "admin",
            "admin@example.test",
            "test-password",
        )
        self.client.force_login(self.user)
        self.category = Category.objects.create(name="Одежда", slug="clothes")

    def product_data(self, **extra):
        return {
            "name": "",
            "name_uz": "",
            "description": "",
            "description_uz": "",
            "category": self.category.pk,
            "is_published": "on",
            "variants-TOTAL_FORMS": "0",
            "variants-INITIAL_FORMS": "0",
            "images-TOTAL_FORMS": "0",
            "images-INITIAL_FORMS": "0",
            "_save": "Save",
            **extra,
        }

    def test_ru_and_uz_only_categories(self):
        for language, name in [("ru", "Обувь"), ("uz", "Poyabzal")]:
            data = {
                "name": name if language == "ru" else "",
                "name_uz": name if language == "uz" else "",
                "slug": language,
                "parent": self.category.pk,
                "_save": "Save",
            }
            response = self.client.post("/admin/store/category/add/", data)
            self.assertEqual(response.status_code, 302)
            obj = Category.objects.get(slug=language)
            self.assertEqual(obj.get_localized_name(language), name)
            self.assertEqual(obj.parent_id, self.category.pk)

    def test_ru_and_uz_only_products_optional_descriptions(self):
        for field, name in [("name", "Футболка"), ("name_uz", "Ko‘ylak")]:
            response = self.client.post(
                "/admin/store/product/add/", self.product_data(**{field: name})
            )
            self.assertEqual(response.status_code, 302)
            obj = Product.objects.get(**{field: name})
            self.assertTrue(obj.is_published)
            self.assertEqual(obj.description, "")
            self.assertEqual(obj.description_uz, "")

    def test_edit_both_translations(self):
        obj = Product.objects.create(name="Old", category=self.category)
        response = self.client.post(
            f"/admin/store/product/{obj.pk}/change/",
            self.product_data(
                name="Рубашка",
                name_uz="Ko‘ylak",
                description="Описание",
                description_uz="Tavsif",
            ),
        )
        self.assertEqual(response.status_code, 302)
        obj.refresh_from_db()
        self.assertEqual(
            (obj.name, obj.name_uz, obj.description, obj.description_uz),
            ("Рубашка", "Ko‘ylak", "Описание", "Tavsif"),
        )
        response = self.client.post(
            f"/admin/store/category/{self.category.pk}/change/",
            {"name": "Одежда", "name_uz": "Kiyim", "slug": "clothes", "_save": "Save"},
        )
        self.assertEqual(response.status_code, 302)
        self.category.refresh_from_db()
        self.assertEqual(self.category.name_uz, "Kiyim")

    def test_blank_names_rejected(self):
        response = self.client.post(
            "/admin/store/product/add/", self.product_data(name="  ", name_uz=" ")
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.context["adminform"].form.non_field_errors())
        self.assertFalse(Product.objects.exists())
        response = self.client.post(
            "/admin/store/category/add/",
            {"name": " ", "name_uz": "  ", "slug": "invalid", "_save": "Save"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Category.objects.filter(slug="invalid").exists())

    def test_admin_search_and_uz_only_list_label(self):
        p = Product.objects.create(name_uz="Poyabzal", category=self.category)
        other = Product.objects.create(name="Рубашка", category=self.category)
        for term, expected in [("Poyabzal", p.pk), ("Рубашка", other.pk)]:
            response = self.client.get("/admin/store/product/", {"q": term})
            self.assertEqual(
                [o.pk for o in response.context["cl"].result_list], [expected]
            )
            self.assertContains(response, term)
        c = Category.objects.create(name_uz="Aksessuar", slug="acc")
        for term, expected in [("Aksessuar", c.pk), ("Одежда", self.category.pk)]:
            response = self.client.get("/admin/store/category/", {"q": term})
            self.assertEqual(
                [o.pk for o in response.context["cl"].result_list], [expected]
            )
            self.assertContains(response, term)

    def test_bilingual_labels_fieldsets_and_slug_sources(self):
        response = self.client.get("/admin/store/product/add/")
        form = response.context["adminform"].form
        for name, label in [
            ("name", "Название (RU)"),
            ("name_uz", "Nomi (UZ)"),
            ("description", "Описание (RU)"),
            ("description_uz", "Tavsif (UZ)"),
        ]:
            self.assertEqual(form.fields[name].label, label)
        fieldsets = response.context["adminform"].fieldsets
        self.assertTrue(any("name_uz" in options["fields"] for _, options in fieldsets))
        response = self.client.get("/admin/store/category/add/")
        sources = response.context["adminform"].prepopulated_fields[0]["dependencies"]
        self.assertEqual({field.name for field in sources}, {"name", "name_uz"})

    def test_switch_language_changes_ui_not_content_or_api(self):
        p = Product.objects.create(
            name="Рубашка",
            name_uz="Ko‘ylak",
            description="Описание",
            description_uz="Tavsif",
            category=self.category,
            is_published=True,
        )
        before = Product.objects.values().get(pk=p.pk)
        api_before = self.client.get(f"/api/products/{p.pk}/").json()
        for language in ("uz", "ru"):
            response = self.client.post(
                "/admin/set-language/", {"language": language, "next": "/admin/"}
            )
            self.assertEqual(response.status_code, 302)
            self.assertEqual(
                response.cookies[settings.LANGUAGE_COOKIE_NAME].value, language
            )
            response = self.client.get("/admin/")
            self.assertEqual(response.wsgi_request.LANGUAGE_CODE, language)
            with translation.override(language):
                self.assertContains(
                    response, translation.gettext("Site administration")
                )
            self.assertEqual(Product.objects.values().get(pk=p.pk), before)
            self.assertEqual(
                self.client.get(f"/api/products/{p.pk}/").json(), api_before
            )

    def test_switch_is_staff_only_post_and_csrf_protected(self):
        self.assertEqual(self.client.get("/admin/set-language/").status_code, 405)
        for user in (None, get_user_model().objects.create_user("buyer")):
            client = Client()
            if user:
                client.force_login(user)
            response = client.post("/admin/set-language/", {"language": "uz"})
            self.assertEqual(response.status_code, 302)
            self.assertNotIn(settings.LANGUAGE_COOKIE_NAME, response.cookies)
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.user)
        self.assertEqual(
            client.post("/admin/set-language/", {"language": "uz"}).status_code, 403
        )
        response = client.get("/admin/")
        self.assertContains(response, "/admin/set-language/")
        token = client.cookies["csrftoken"].value
        response = client.post(
            "/admin/set-language/",
            {"language": "uz", "next": "/admin/", "csrfmiddlewaretoken": token},
        )
        self.assertEqual(response.status_code, 302)

    def test_external_redirect_is_not_allowed(self):
        response = self.client.post(
            "/admin/set-language/",
            {"language": "ru", "next": "https://example.test/steal"},
        )
        self.assertEqual(response.status_code, 302)
        self.assertFalse(response["Location"].startswith("https://example.test"))

    def test_admin_locale_does_not_change_public_api_errors(self):
        self.client.post("/admin/set-language/", {"language": "uz", "next": "/admin/"})
        response = self.client.get("/api/products/999999/", HTTP_ACCEPT_LANGUAGE="uz")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            str(response.data["detail"]), "No Product matches the given query."
        )
        self.assertNotIn("Content-Language", response)
        self.assertNotIn("Accept-Language", response.get("Vary", ""))

    def test_product_admin_simple_fieldsets(self):
        response = self.client.get("/admin/store/product/add/")
        self.assertEqual(response.status_code, 200)

        fieldsets = response.context["adminform"].fieldsets

        self.assertEqual(
            fieldsets[0][1]["fields"],
            ("category", "is_published"),
        )
        self.assertEqual(
            fieldsets[1][1]["fields"],
            ("name", "description"),
        )
        self.assertEqual(
            fieldsets[2][1]["fields"],
            ("name_uz", "description_uz"),
        )
        self.assertIn("collapse", fieldsets[2][1]["classes"])

    def test_product_inlines_use_stacked_layout(self):
        self.assertTrue(
            issubclass(ProductVariantInline, admin.StackedInline),
        )
        self.assertTrue(
            issubclass(ProductImageInline, admin.StackedInline),
        )
