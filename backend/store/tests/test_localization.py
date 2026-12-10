from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from store.models import Category, Product


class LocalizationTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name="Обувь", slug="shoes")

    def test_ru_only(self):
        p = Product.objects.create(
            category=self.category,
            name_ru="Ботинки",
            description_ru="Описание",
        )
        self.assertEqual(p.name, "Ботинки")
        self.assertEqual(p.get_localized_name("uz"), "Ботинки")
        self.assertEqual(p.get_localized_description("ru"), "Описание")

    def test_uz_only_and_empty_description(self):
        p = Product.objects.create(category=self.category, name_uz="Etik")
        self.assertEqual(p.get_localized_name("ru"), "Etik")
        self.assertEqual(p.get_localized_name("uz"), "Etik")
        self.assertEqual(p.get_localized_description("ru"), "")
        p.full_clean()

    def test_bilingual_and_per_field_fallback(self):
        p = Product.objects.create(
            category=self.category,
            name="Ботинки",
            name_uz="Etik",
            description_uz="Tavsif",
        )
        self.assertEqual(p.get_localized_name("RU-ru"), "Ботинки")
        self.assertEqual(p.get_localized_name(" UZ_latn "), "Etik")
        self.assertEqual(p.get_localized_description("ru"), "Tavsif")
        p.description_ru = "Описание"
        p.save()
        self.assertEqual(p.get_localized_description("ru"), "Описание")

    @override_settings(STORE_DEFAULT_LANGUAGE="ru-RU")
    def test_configurable_default_and_unknown_language(self):
        p = Product(name="Русский", name_uz="Uzbek")
        for language in (None, "", "de", "   "):
            self.assertEqual(p.get_localized_name(language), "Русский")
        with override_settings(STORE_DEFAULT_LANGUAGE="uz-Latn"):
            self.assertEqual(p.get_localized_name(), "Uzbek")

    def test_categories_and_multiple_uz_only_names(self):
        for slug, name in [("clothes", "Kiyim"), ("accessories", "Aksessuar")]:
            c = Category.objects.create(name_uz=name, slug=slug)
            self.assertEqual(c.get_localized_name("ru"), name)
            c.full_clean()
        self.category.name_uz = "Poyabzal"
        self.category.save()
        self.assertEqual(self.category.get_localized_name("uz"), "Poyabzal")
        self.assertEqual(self.category.get_localized_name("ru"), "Обувь")

    def test_names_required_and_whitespace_ignored(self):
        for ru, uz in [("", ""), ("  ", "\t"), ("\n", "")]:
            for model, kwargs in [
                (Category, {"slug": "invalid"}),
                (Product, {"category": self.category}),
            ]:
                with self.subTest(model=model, ru=ru, uz=uz):
                    with self.assertRaises(ValidationError):
                        model.objects.create(name=ru, name_uz=uz, **kwargs)
        p = Product.objects.create(category=self.category, name="  ", name_uz="Etik")
        self.assertEqual(p.get_localized_name("ru"), "Etik")

    def test_api_contract_and_legacy_writes(self):
        p = Product.objects.create(
            category=self.category,
            name="Old",
            description=" Original ",
            is_published=True,
        )
        p.name = "Updated"
        p.description = "Changed"
        p.save()
        data = APIClient().get(f"/api/products/{p.pk}/").data
        self.assertEqual(data["name"], "Updated")
        self.assertEqual(data["description"], "Changed")
        self.assertNotIn("name_uz", data)
        self.assertEqual(p.name_ru, "Updated")
        self.assertEqual(p.description_ru, "Changed")

    def test_uz_only_public_api_and_search(self):
        p = Product.objects.create(
            category=self.category,
            name_uz="Etik",
            description_uz="Tavsif",
            is_published=True,
        )
        data = APIClient().get(f"/api/products/{p.pk}/").data
        self.assertEqual((data["name"], data["description"]), ("Etik", "Tavsif"))
        self.assertEqual(APIClient().get("/api/products/?search=Etik").data["count"], 1)

    def test_api_uses_requested_language(self):
        self.category.name_uz = "Poyabzal"
        self.category.save()

        product = Product.objects.create(
            category=self.category,
            name="Ботинки",
            name_uz="Etik",
            description="Русское описание",
            description_uz="O‘zbekcha tavsif",
            is_published=True,
        )

        client = APIClient()

        for language, name, description in (
            ("ru", "Ботинки", "Русское описание"),
            ("uz", "Etik", "O‘zbekcha tavsif"),
        ):
            response = client.get(f"/api/products/{product.pk}/?lang={language}")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data["name"], name)
            self.assertEqual(response.data["description"], description)

        response = client.get("/api/categories/?lang=uz")
        self.assertEqual(response.data["results"][0]["name"], "Poyabzal")

    def test_api_default_language_remains_russian(self):
        product = Product.objects.create(
            category=self.category,
            name="Ботинки",
            name_uz="Etik",
            is_published=True,
        )

        response = APIClient().get(f"/api/products/{product.pk}/")
        self.assertEqual(response.data["name"], "Ботинки")
