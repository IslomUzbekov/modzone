from io import BytesIO

from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from store.models import Category, Order, OrderItem, Product


class ReviewTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        category = Category.objects.create(name="Reviews", slug="review-fixture")
        cls.product = Product.objects.create(name="Reviewed", category=category, is_published=True)
        cls.unrated = Product.objects.create(name="Unrated", category=category, is_published=True)
        cls.first = get_user_model().objects.create_user(username="buyer-first", first_name="Test Buyer")
        cls.other = get_user_model().objects.create_user(username="buyer-other")
        order = Order.objects.create(user=cls.first, status=Order.Status.DELIVERED)
        OrderItem.objects.create(order=order, product=cls.product, size="M", color="White", price=100, quantity=1)
        incomplete = Order.objects.create(user=cls.other, status=Order.Status.REFUSED)
        OrderItem.objects.create(order=incomplete, product=cls.product, price=100, quantity=1)

    def setUp(self):
        self.root = f"/api/products/{self.product.pk}/reviews/"
        self.mine = self.root + "mine/"
        self.buyer = APIClient(enforce_csrf_checks=True)
        self.buyer.force_login(self.first)
        self.csrf = self.buyer.get("/api/auth/session/").json()["csrf"]

    def put_review(self, rating=5, text="Good"):
        return self.buyer.put(self.mine, {"rating": rating, "text": text}, format="json", HTTP_X_CSRFTOKEN=self.csrf)

    def test_eligibility_csrf_validation_and_one_review(self):
        self.assertFalse(self.client.get(self.mine).json()["eligible"])
        self.assertTrue(self.buyer.get(self.mine).json()["eligible"])
        self.assertEqual(self.buyer.put(self.mine, {"rating": 5}, format="json").status_code, 403)
        self.assertEqual(self.put_review(rating=6).status_code, 400)
        self.assertEqual(self.put_review().status_code, 200)
        self.assertEqual(self.put_review(rating=4).status_code, 200)
        from store.models import ProductReview

        self.assertEqual(ProductReview.objects.count(), 1)
        self.client.force_login(self.other)
        self.assertFalse(self.client.get(self.mine).json()["eligible"])
        self.assertEqual(self.client.put(self.mine, {"rating": 1}, content_type="application/json").status_code, 403)
        self.assertEqual(self.client.delete(self.mine).status_code, 404)

    def test_moderation_visibility_response_stats_and_sort(self):
        from store.models import ProductReview

        self.put_review()
        self.assertEqual(self.client.get(self.root).json()["results"], [])
        ProductReview.objects.update(status=ProductReview.Status.PUBLISHED, seller_response="Thank you")
        listing = self.client.get(self.root).json()
        self.assertEqual(listing["stats"], {"average": 5.0, "count": 1, "distribution": {"1": 0, "2": 0, "3": 0, "4": 0, "5": 1}})
        review, = listing["results"]
        self.assertEqual((review["author"], review["size"], review["color"], review["seller_response"]),
                         ("Test", "M", "White", "Thank you"))
        self.assertNotIn("user_id", review)
        self.assertNotIn("purchase_id", review)
        for ordering in ("-rating", "-reviews"):
            rows = self.client.get(f"/api/products/?ordering={ordering}").json()["results"]
            self.assertEqual([item["id"] for item in rows], [self.product.pk, self.unrated.pk])
            self.assertEqual((rows[0]["review_average"], rows[0]["review_count"]), (5.0, 1))
        self.assertEqual(self.put_review(rating=4).status_code, 200)
        self.assertEqual(self.client.get(self.root).json()["stats"]["count"], 0)
        self.assertEqual(self.buyer.delete(self.mine, HTTP_X_CSRFTOKEN=self.csrf).status_code, 204)
        self.assertFalse(ProductReview.objects.exists())

    def test_photo_validation_moderation_and_removal(self):
        from tempfile import TemporaryDirectory
        from store.models import ProductReview

        self.put_review()
        with TemporaryDirectory() as root, self.settings(MEDIA_ROOT=root + "/media"):
            url = self.mine + "photos/"
            def upload(file):
                return self.buyer.put(url, {"image": file}, format="multipart", HTTP_X_CSRFTOKEN=self.csrf)
            self.assertEqual(upload(SimpleUploadedFile("fake.jpg", b"<script>")).status_code, 400)
            for _ in range(3):
                buffer = BytesIO()
                Image.new("RGB", (28, 36)).save(buffer, format="PNG")
                reply = upload(SimpleUploadedFile("upload.png", buffer.getvalue(), content_type="image/png"))
                self.assertEqual(reply.status_code, 201)
            photo = reply.json()
            self.assertEqual(self.client.get(photo["url"]).status_code, 404)
            owner_response = self.buyer.get(photo["url"])
            self.assertEqual(owner_response.status_code, 200)
            list(owner_response.streaming_content)
            ProductReview.objects.update(status=ProductReview.Status.PUBLISHED)
            response = self.client.get(photo["url"])
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "image/jpeg")
            list(response.streaming_content)
            self.assertEqual(self.buyer.delete(url + str(photo["id"]) + "/", HTTP_X_CSRFTOKEN=self.csrf).status_code, 204)
            self.assertEqual(self.client.get(photo["url"]).status_code, 404)
