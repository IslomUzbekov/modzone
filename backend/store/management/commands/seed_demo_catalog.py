import csv
import os
import re
from collections import defaultdict
from decimal import Decimal, ROUND_CEILING
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from store.models import (
    Category, Product, ProductImage, ProductVariant, Promotion,
    StoreSettings, StorefrontBrand, StorefrontCollection,
)

DATA = Path(__file__).resolve().parents[2] / "demo_data"
MEDIA_PREFIX = "demo19b"
CATEGORIES = {
    "clothing": ("Одежда", "Kiyimlar", None),
    "footwear": ("Обувь", "Oyoq kiyim", None),
    "extras": ("Сумки и аксессуары", "Sumkalar va aksessuarlar", None),
    "tee": ("Футболки и топы", "Futbolka va toplar", "clothing"),
    "shirt": ("Рубашки и блузы", "Ko‘ylak va bluzkalar", "clothing"),
    "dress": ("Платья", "Ko‘ylaklar", "clothing"),
    "pants": ("Джинсы и брюки", "Jinsi va shimlar", "clothing"),
    "sweat": ("Худи и свитшоты", "Hudi va svitshotlar", "clothing"),
    "coat": ("Верхняя одежда", "Ustki kiyimlar", "clothing"),
    "skirt": ("Юбки", "Yubkalar", "clothing"),
    "shoe": ("Туфли, кеды и ботинки", "Tufli, keda va botinkalar", "footwear"),
    "bag": ("Сумки", "Sumkalar", "extras"),
    "acc": ("Аксессуары", "Aksessuarlar", "extras"),
}
SALE = dict.fromkeys((
    "TEE-01", "TEE-04", "TEE-09", "SHIRT-02", "SHIRT-05", "DRESS-02", "DRESS-07",
    "PANTS-01", "PANTS-05", "PANTS-10", "SWEAT-04", "SWEAT-07", "COAT-04",
    "COAT-06", "SKIRT-01", "SKIRT-05", "SHOE-03", "SHOE-07", "SHOE-11",
    "BAG-03", "BAG-07", "ACC-08",
))
for index, key in enumerate(SALE):
    SALE[key] = (10, 15, 20, 25, 30, 35)[index % 6]

SOLD_OUT = {"SKIRT-02", "DRESS-03", "ACC-04", "SHOE-12"}
COLLECTIONS = {
    "everyday": ("На каждый день", "Har kuni uchun", ("TEE", "SHIRT", "PANTS", "SKIRT", "BAG")),
    "office": ("В офис", "Ofis uchun", ("SHIRT", "COAT", "PANTS", "SHOE")),
    "weekend": ("Выходные без спешки", "Shoshilmasdan dam olish", ("SWEAT", "TEE", "SKIRT", "ACC")),
    "season": ("Сезонные сочетания", "Mavsumiy obrazlar", ("COAT", "DRESS", "SWEAT", "ACC")),
    "shoes": ("Обувь на каждый день", "Kundalik oyoq kiyim", ("SHOE",)),
    "deals": ("Специальные предложения", "Maxsus takliflar", ()),
}
BANNERS = {
    "banner-new": ("Новая коллекция", "Yangi to‘plam",
                   "Базовые силуэты для повседневных сочетаний.", "Kundalik obrazlar uchun asosiy bichimlar.", "everyday"),
    "banner-season": ("Сезонная подборка", "Mavsumiy tanlov",
                      "Многослойные образы на прохладные дни.", "Salqin kunlar uchun qatlamli obrazlar.", "season"),
    "banner-deals": ("Специальные предложения", "Maxsus takliflar",
                      "Выбранные модели по демо-ценам.", "Demo narxlardagi tanlangan modellar.", "deals"),
}


def require_demo_target():
    config = settings.DATABASES["default"]
    target = tuple(str(config.get(key)) for key in ("ENGINE", "HOST", "PORT", "USER", "NAME"))
    expected = ("django.db.backends.postgresql", "127.0.0.1", "55434", "modzone_demo", "modzone_demo")
    if (
        settings.SETTINGS_MODULE != "config.settings.demo"
        or os.environ.get("MODZONE_DEMO_ENABLED") != "1"
        or target != expected
        or Path(settings.MEDIA_ROOT).resolve() != settings.BASE_DIR.resolve() / "demo_media"
        or settings.TELEGRAM_BOT_TOKEN
        or settings.TELEGRAM_OIDC_CLIENT_ID
        or settings.TELEGRAM_OIDC_CLIENT_SECRET
        or settings.TELEGRAM_OIDC_REDIRECT_URI
    ):
        raise CommandError("Use the approved demo settings, PostgreSQL 55434 and dedicated demo media.")


def tsv(name):
    with (DATA / name).open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream, delimiter="\t"))


def load_catalog():
    rows = tsv("catalog.tsv")
    identifiers = {row["id"] for row in rows}
    if len(identifiers) != len(rows):
        raise CommandError("Duplicate product identifiers in catalog.tsv.")
    for row in rows:
        key = row["id"]
        group = key.split("-")[0].lower()
        if not re.fullmatch(r"[A-Z]+-[0-9]{2}", key) or not CATEGORIES.get(group, (None, None, None))[2]:
            raise CommandError(f"Invalid catalog identifier: {key}.")
        if any(not row[field].strip() for field in ("name_ru", "name_uz", "description_ru", "description_uz")):
            raise CommandError(f"Missing localized content: {key}.")
        if not row["price"].isdecimal() or not 29000 <= int(row["price"]) <= 899000:
            raise CommandError(f"Invalid demo price: {key}.")

    photos = defaultdict(list)
    filenames = set()
    for row in tsv("image_sources.tsv"):
        key, filename, color = row["key"], row["filename"], row["color"]
        if key not in identifiers | BANNERS.keys() or filename in filenames:
            raise CommandError(f"Invalid or repeated image assignment: {key} / {filename}.")
        if (
            not re.fullmatch(r"pexels-[0-9]+\.webp", filename)
            or not re.fullmatch(r"[A-Za-z]*", color)
            or not row["author"]
            or row["license"] != "https://www.pexels.com/license/"
            or not re.fullmatch(r"https://www\.pexels\.com/photo/[a-z0-9-]+-" + filename[7:-5] + r"/", row["source"])
        ):
            raise CommandError(f"Invalid photo provenance: {filename}.")
        try:
            with Image.open(DATA / "images" / filename) as asset:
                if asset.format != "WEBP" or not 1 <= max(asset.size) <= 1200:
                    raise CommandError(f"Invalid photo format or dimensions: {filename}.")
                asset.verify()
        except (OSError, UnidentifiedImageError) as error:
            raise CommandError(f"Cannot read demo photo: {filename}.") from error
        filenames.add(filename)
        photos[key].append(row)
    if any(len(photos[key]) != 1 or photos[key][0]["color"] for key in BANNERS):
        raise CommandError("Each banner needs exactly one untagged licensed photo.")
    return rows, photos


def variant_values(row, gallery):
    key = row["id"]
    group, sequence = key.split("-")
    index = int(sequence)
    colors = list(dict.fromkeys(image["color"] for image in gallery))
    if not colors:
        colors = [("Black", "White", "Beige", "Blue", "Brown", "Gray", "Green")[index % 7]]
        if index % 3 == 0:
            colors.append("Black")
    if group in {"BAG", "ACC"}:
        sizes = [""]
    elif group == "SHOE":
        sizes = [str(size) for size in range(35 + index % 2, 42)]
    else:
        sizes = ["XS", "S", "M", "L", "XL"] if index % 2 else ["S", "M", "L", "XL"]
    base = Decimal(row["price"])
    for color_index, color in enumerate(colors):
        for size_index, size in enumerate(sizes if color_index == 0 else sizes[1:4] or sizes):
            yield {
                "sku": f"MZ19B-{key}-{color_index * 10 + size_index + 1:02}",
                "price": base + 5000 * color_index,
                "compare_at_price": (
                    ((base + 5000 * color_index) / (100 - SALE[key]) / 10)
                    .to_integral_value(rounding=ROUND_CEILING) * 1000
                    if key in SALE else None
                ),
                "color": color,
                "size": size,
                "stock_qty": 0 if key in SOLD_OUT else (
                    0 if size_index == 0 and index % 4 == 0 else 1 + (index + size_index * 3) % 10
                ),
            }


def seed_product(row, category, gallery):
    key = row["id"]
    variants = list(variant_values(row, gallery))
    existing = {
        item.sku: item for item in ProductVariant.objects.select_related("product")
        .filter(sku__in=[variant["sku"] for variant in variants])
    }
    if existing:
        anchor = existing.get(variants[0]["sku"])
        if (
            not anchor or anchor.product.category_id != category.pk
            or (anchor.product.name, anchor.product.name_uz) != (row["name_ru"], row["name_uz"])
            or any(item.product_id != anchor.product_id for item in existing.values())
        ):
            raise CommandError(f"Reserved demo SKU conflict: MZ19B-{key}.")
        product = anchor.product
    else:
        product = Product.objects.create(
            name=row["name_ru"], name_uz=row["name_uz"],
            description=row["description_ru"], description_uz=row["description_uz"],
            category=category, is_published=bool(gallery),
        )
    for variant in variants:
        if variant["sku"] not in existing:
            ProductVariant.objects.create(product=product, **variant)
    for order, image in enumerate(gallery):
        path = f"{MEDIA_PREFIX}/{image['filename']}"
        if not ProductImage.objects.filter(product=product, image=path).exists():
            ProductImage.objects.create(product=product, image=path, alt=row["name_ru"],
                                        color=image["color"], sort_order=order)
    return product


def copy_photos(photos):
    root = Path(settings.MEDIA_ROOT).resolve()
    destination = root / MEDIA_PREFIX
    destination.mkdir(parents=True, exist_ok=True)
    if destination.resolve() != destination:
        raise CommandError("Demo photo directory points outside its dedicated location.")
    for gallery in photos.values():
        for image in gallery:
            filename = image["filename"]
            target = destination / filename
            original = (DATA / "images" / filename).read_bytes()
            if target.resolve() != target:
                raise CommandError(f"Demo photo path points elsewhere: {filename}.")
            try:
                with target.open("xb") as stream:
                    stream.write(original)
            except FileExistsError:
                if target.read_bytes() != original:
                    raise CommandError(f"Existing demo media differs: {filename}.")


class Command(BaseCommand):
    help = "Seed the isolated Modzone demo catalog. Existing merchant and demo records retain their edits."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Validate source data and count the import without writes.")

    def handle(self, *args, **options):
        require_demo_target()
        rows, photos = load_catalog()
        published = sum(bool(photos[row["id"]]) for row in rows)
        variants = sum(len(list(variant_values(row, photos[row["id"]]))) for row in rows)
        label = "Validated plan" if options["dry_run"] else "Demo import"
        if not options["dry_run"]:
            self.import_catalog(rows, photos)
        self.stdout.write(self.style.SUCCESS(
            f"{label}: {len(CATEGORIES)} categories, {len(rows)} products "
            f"({published} with licensed photos, {len(rows) - published} without), {variants} variants, "
            f"{sum(len(photos[row['id']]) for row in rows)} product images, "
            f"{len(SALE)} discounted products, {len(BANNERS)} banners, {len(COLLECTIONS)} collections."
        ))

    @transaction.atomic
    def import_catalog(self, rows, photos):
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", [190219])
        categories = {}
        for key, (name, name_uz, parent) in CATEGORIES.items():
            category, _ = Category.objects.get_or_create(
                slug=f"modzone-demo-{key}",
                defaults={"name": name, "name_uz": name_uz, "parent": categories.get(parent)},
            )
            expected_parent = categories[parent].pk if parent else None
            if (category.name, category.name_uz, category.parent_id) != (name, name_uz, expected_parent):
                raise CommandError(f"Reserved demo category conflict: {category.slug}.")
            categories[key] = category

        products = {}
        for row in sorted(rows, key=lambda row: (int(row["id"][-2:]) * 7 % 13, row["id"])):
            key = row["id"]
            products[key] = seed_product(row, categories[key.split("-")[0].lower()], photos[key])

        collections = {}
        for sequence, (key, (name, name_uz, groups)) in enumerate(COLLECTIONS.items()):
            items = [
                product.pk for item, product in products.items()
                if product.is_published and item not in SOLD_OUT
                and (item.split("-")[0] in groups if groups else item in SALE)
            ][:12]
            if not items:
                raise CommandError(f"No published products for collection: {key}.")
            collection, created = StorefrontCollection.objects.get_or_create(
                name=name, name_uz=name_uz,
                defaults={"is_published": True, "sort_order": sequence,
                          "kind": "featured" if key == "everyday" else "collection"},
            )
            if created:
                collection.products.add(*items)
            elif not set(collection.products.values_list("pk", flat=True)).issubset(
                {product.pk for product in products.values()}
            ) or not collection.products.exists():
                raise CommandError(f"Reserved demo collection conflict: {name}.")
            collections[key] = collection

        for sequence, (key, (name, name_uz, subtitle, subtitle_uz, target)) in enumerate(BANNERS.items()):
            Promotion.objects.get_or_create(
                image=f"{MEDIA_PREFIX}/{photos[key][0]['filename']}",
                defaults={"name": name, "name_uz": name_uz, "subtitle": subtitle, "subtitle_uz": subtitle_uz,
                          "is_published": True, "sort_order": sequence,
                          "link": f"/catalog?collection={collections[target].pk}"},
            )
        StorefrontBrand.objects.get_or_create(
            pk=1, defaults={"name": "Modzone Demo", "primary": "#171717", "accent": "#a1a1aa",
                            "tagline": "Демонстрационный магазин EDD Tech",
                            "tagline_uz": "EDD Tech demo do‘koni", "show_best": False},
        )
        StoreSettings.objects.get_or_create(
            pk=1, defaults={"pickup_enabled": True, "pickup_details": "Демо-самовывоз · Demo olib ketish",
                            "delivery_mode": "quote", "coverage": "Демо-зона · Demo hududi"},
        )
        copy_photos(photos)
