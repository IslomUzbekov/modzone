import base64
import json
from decimal import Decimal
from datetime import datetime
from uuid import uuid4
from django.conf import settings
from django.contrib.auth.models import User
from django.db import transaction
from django.utils.dateparse import parse_datetime

from store.models import (
    Category, Favorite, Order, OrderEvent, OrderItem, Product, ProductImage, ProductReview, ProductSizeChart,
    ProductVariant, Promotion, StorefrontBrand, StorefrontCollection, StoreSettings, TelegramProfile, normalize_color,
)
from store.services.store_identity import require_store_identity

assert settings.SYNTHETIC_STORE and settings.DATABASES["default"]["NAME"] == "synthetic"
require_store_identity()
fixture = json.loads(base64.b64decode(FIXTURE))
audience = {"Женщинам": "women", "Мужчинам": "men", "Детям": "children"}
groups = {"Одежда": "clothing", "Обувь": "footwear", "Аксессуары": "accessories"}
statuses = {"placed":"created", "confirmed":"confirmed", "packing":"preparing", "in_delivery":"dispatched",
            "ready":"preparing", "received":"delivered", "cancelled":"cancelled"}


def image_path(url):
    return "lab/" + url.rsplit("/", 1)[-1]


with transaction.atomic():
    buyer = User.objects.create_user("lab-preview-buyer", first_name="Демо-покупатель / Demo xaridor")
    TelegramProfile.objects.create(user=buyer, telegram_id=410150, welcome_completed=True)
    StoreSettings.objects.update_or_create(pk=1, defaults={
        "pickup_enabled": True, "pickup_details": "Тестовая точка самовывоза Modzone",
        "delivery_mode": "free", "coverage": "Ташкент", "transfer_enabled": True,
        "transfer_instructions": "Реквизиты синтетического магазина",
    })
    StorefrontBrand.objects.update_or_create(pk=1, defaults={
        "name": "Modzone", "theme_id": "bloom", "audiences": list(dict.fromkeys(
            audience[row["audience"]] for row in fixture["products"]
        )),
    })
    roots = {}
    categories = {}
    products = {}
    variants = {}
    ordered = {}
    collection_map = {}
    photo_count = 0

    for group, slug in groups.items():
        if any(row["category"] == group for row in fixture["products"]):
            roots[group] = Category.objects.create(name=group, slug=slug)
    for sequence, item in enumerate(fixture["products"]):
        group = item["category"]
        title = item["subcategory"]
        key = (group, title)
        if key not in categories:
            categories[key] = Category.objects.create(name=title, slug=f"lab-{len(categories)+1}", parent=roots[group])
        product = Product.objects.create(
            name=item["title"], name_uz=item["titleUz"] if item["titleUz"] != item["title"] else "",
            description=item["description"], description_uz=item.get("descriptionUz") or "",
            category=categories[key], is_published=True, audience=audience[item["audience"]],
        )
        products[item["id"]] = product
        seen = set()
        for variant in item["variants"]:
            combination = (normalize_color(variant["color"]), variant["size"].casefold())
            if combination in seen:
                continue
            seen.add(combination)
            previous = variant.get("previousPrice")
            variants[variant["id"]] = ProductVariant.objects.create(
                product=product, sku=f"LAB-{len(variants)+1}", size=variant["size"], color=variant["color"],
                price=variant["price"], stock_qty=variant["stock"],
                compare_at_price=previous if previous and previous > variant["price"] else None,
            )
        gallery_order = 0
        for color, photos in item["galleries"].items():
            for image in photos:
                ProductImage.objects.create(product=product, color=color, image=image_path(image["src"]), sort_order=gallery_order)
                gallery_order += 1
                photo_count += 1
        if item.get("chart"):
            ProductSizeChart.objects.create(product=product, columns=item["chart"]["columns"], rows=item["chart"]["rows"])
        if sequence < 4:
            Favorite.objects.create(user=buyer, product=product)
    for order_data in fixture["orders"]:
        draft = order_data["draft"]
        method = draft["payment"] if draft["payment"] in {"cash", "transfer"} else "cash"
        payment = {"due":"unpaid", "pending":"unpaid", "paid":"verified"}[order_data["paymentStatus"]]
        lines = [row for row in order_data["lines"] if row["variant"] in variants]
        total = sum(variants[row["variant"]].price * row["quantity"] for row in lines)
        status = statuses[order_data["events"][-1]["stage"]]
        order = Order.objects.create(
            user=buyer, subtotal=total, total_price=total, delivery_fee=Decimal(0), customer_name=draft["name"],
            phone="", fulfillment=draft["method"], address=draft["address"] if draft["method"] == "delivery" else "",
            pickup_details="Тестовая точка самовывоза Modzone" if draft["method"] == "pickup" else "",
            payment_method=method, payment_status=payment, status=status, idempotency_key=uuid4(),
        )
        Order.objects.filter(pk=order.pk).update(created_at=parse_datetime(order_data["at"]))
        ordered[order_data["number"]] = order.pk
        for row in lines:
            variant = variants[row["variant"]]
            OrderItem.objects.create(
                order=order, product=variant.product, variant=variant, product_name=variant.product.name,
                color=variant.color, size=variant.size, quantity=row["quantity"], price=variant.price,
                line_subtotal=variant.price * row["quantity"],
            )
        for event in order_data["events"]:
            event_status = statuses[event["stage"]]
            log = OrderEvent.objects.create(order=order, kind=event_status, status=event_status)
            OrderEvent.objects.filter(pk=log.pk).update(created_at=parse_datetime(event["at"]))
    used_reviews = 0
    for review in fixture["reviews"]:
        item = products.get(review["id"])
        if not item:
            continue
        author = User.objects.create_user(f"lab-review-{used_reviews}", first_name="Покупатель")
        saved = ProductReview.objects.create(product=item, customer=author, rating=review["stars"],
                                             text=review["ru"], status=ProductReview.Status.PUBLISHED)
        ProductReview.objects.filter(pk=saved.pk).update(created_at=datetime.fromisoformat(review["date"] + "T12:00:00+00:00"))
        used_reviews += 1
    for index, collection in enumerate(fixture["collections"]):
        if not collection["products"]:
            continue
        item = StorefrontCollection.objects.create(name=collection["ru"], name_uz=collection["uz"],
                                                    is_published=True, sort_order=index)
        item.products.set(products[key].pk for key in collection["products"])
        collection_map[collection["id"]] = item.pk
        photo_key = {"everyday":"everyday", "season":"category"}.get(collection["id"])
        photo = fixture["banners"].get(photo_key)
        if not photo:
            photo = next((photo for entry in fixture["products"] if entry["id"] in collection["products"]
                          for gallery in entry["galleries"].values() for photo in gallery), None)
        if photo:
            Promotion.objects.create(
                name=collection["ru"], name_uz=collection["uz"], image=image_path(photo["src"]),
                link=f"/catalog?collection={item.pk}", is_published=True, sort_order=index,
            )
    print("LAB_MANIFEST " + json.dumps({
        "products": {key: product.pk for key, product in products.items()}, "orders": ordered,
        "category_ids": {title: row.pk for (_, title), row in categories.items()},
        "collection_ids": collection_map, "categories": len(categories) + len(roots), "variants": len(variants), "photos": photo_count,
        "reviews": used_reviews, "favorites": Favorite.objects.filter(user=buyer).count(),
        "collections": len(collection_map), "banners": Promotion.objects.count(),
        "id": str(require_store_identity()),
    }))
