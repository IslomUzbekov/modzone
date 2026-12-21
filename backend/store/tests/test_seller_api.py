from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from django.contrib.auth.models import Group, User
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase
from rest_framework.test import APIClient

from store.models import (
    Category, Order, OrderEvent, Product, ProductVariant, SellerSession, StorefrontBrand,
    StoreIdentity, TelegramProfile,
)
from store.services.store_roles import group_name, provision_roles, set_staff_roles

PREFIX = "/api/seller/v1/"
PASSWORD = "synthetic-test-password"


def staff(role):
    employee = User.objects.create_user(f"fixture-{role}", password=PASSWORD, is_staff=True)
    employee.groups.add(Group.objects.get(name=group_name(role)))
    return employee


def login(client, employee, password=PASSWORD):
    session = client.get(PREFIX + "session/")
    return client.post(
        PREFIX + "login/", {"username": employee.username, "password": password},
        format="json", HTTP_X_CSRFTOKEN=session.data["csrf_token"],
    )


class SellerAPIContractTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        provision_roles()
        cls.owner = staff("owner")
        cls.inventory = staff("inventory")
        cls.finance = staff("finance")
        cls.manager = staff("manager")
        cls.platform = staff("platform")
        cls.customer = User.objects.create_user("customer", password=PASSWORD)
        TelegramProfile.objects.create(user=cls.customer, telegram_id=410)
        cls.category = Category.objects.create(name="Clothing", slug="clothing")
        cls.product = Product.objects.create(name="Shirt", category=cls.category, is_published=True)
        cls.variant = ProductVariant.objects.create(product=cls.product, sku="SH-1", price=100, stock_qty=12)
        cls.order = Order.objects.create(
            user=cls.customer, status=Order.Status.CREATED, idempotency_key=uuid4(),
            payment_method=Order.Payment.TRANSFER, payment_status=Order.PaymentStatus.UNPAID,
            subtotal=100, total_price=100, delivery_fee=0, fulfillment=Order.Fulfillment.PICKUP,
            customer_name="Synthetic Test", phone="+998900000012", address="Synthetic address",
        )

    def setUp(self):
        self.client = APIClient(enforce_csrf_checks=True)

    def sign_in(self, employee=None):
        response = login(self.client, employee or self.owner)
        self.assertEqual(response.status_code, 200, response.data)
        return {"HTTP_X_CSRFTOKEN": response.data["csrf_token"]}

    def mutate(self, endpoint, data, csrf, key=None):
        return self.client.post(
            PREFIX + endpoint, data, format="json", HTTP_IDEMPOTENCY_KEY=str(key or uuid4()), **csrf,
        )

    def test_operational_filters_and_detail_capabilities(self):
        self.sign_in()
        self.assertEqual(self.client.get(PREFIX + "orders/", {"search": self.order.number}).data["count"], 1)
        self.assertEqual(self.client.get(PREFIX + "orders/", {"search": "Synthetic Test"}).data["count"], 0)
        self.assertEqual(self.client.get(PREFIX + "orders/?active=true").data["count"], 1)
        self.assertEqual(self.client.get(PREFIX + "variants/?max_stock=5").data["count"], 0)
        owner = self.client.get(PREFIX + f"orders/{self.order.pk}/").data["operations"]
        self.assertNotIn("verify_payment", owner["transition"])
        self.sign_in(self.finance)
        finance = self.client.get(PREFIX + f"orders/{self.order.pk}/").data["operations"]
        self.assertEqual(finance["transition"], ["verify_payment"])

    def test_customer_and_admin_sessions_do_not_authorize_seller(self):
        self.client.force_login(self.customer)
        self.assertEqual(self.client.get(PREFIX + "categories/").status_code, 401)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(PREFIX + "categories/").status_code, 401)
        self.assertEqual(login(self.client, self.platform).status_code, 401)

    def test_staff_login_requires_csrf_and_revokes_on_logout(self):
        self.assertEqual(self.client.post(PREFIX + "login/", {}, format="json").status_code, 403)
        headers = self.sign_in()
        self.assertIsNone(self.client.get("/api/auth/session/").json()["user"])
        self.assertEqual(self.client.get("/api/orders/").status_code, 403)
        self.assertEqual(self.client.get(PREFIX + "categories/").status_code, 200)
        self.assertEqual(self.client.post(PREFIX + "logout/", {}).status_code, 403)
        self.assertEqual(self.client.post(PREFIX + "logout/", {}, **headers).status_code, 204)
        self.assertEqual(SellerSession.objects.count(), 0)
        self.assertEqual(self.client.get(PREFIX + "categories/").status_code, 401)

    def test_login_throttle_does_not_accept_correct_password_after_limit(self):
        for _ in range(8):
            self.assertEqual(login(self.client, self.owner, "wrong").status_code, 401)
        response = login(self.client, self.owner)
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data["code"], "login_throttled")
        self.assertEqual(SellerSession.objects.count(), 0)

    def test_role_and_password_changes_revoke_sessions(self):
        self.sign_in(self.manager)
        set_staff_roles(self.manager.pk, self.owner, ["inventory"], True)
        self.assertEqual(self.client.get(PREFIX + "variants/").status_code, 401)
        self.sign_in(self.inventory)
        self.inventory.set_password("rotated-test-password")
        self.inventory.save(update_fields=("password",))
        self.assertEqual(self.client.get(PREFIX + "variants/").status_code, 401)

    def test_cannot_overwrite_stale_category(self):
        csrf = self.sign_in()
        path = f"{PREFIX}categories/{self.category.pk}/"
        etag = self.client.get(path)["ETag"]
        first = self.client.patch(path, {"name": "Updated"}, format="json", HTTP_IF_MATCH=etag, **csrf)
        self.assertEqual(first.status_code, 200, first.data)
        second = self.client.patch(path, {"name": "Stale"}, format="json", HTTP_IF_MATCH=etag, **csrf)
        self.assertEqual(second.status_code, 412)
        self.category.refresh_from_db()
        self.assertEqual(self.category.name, "Updated")

    def test_inventory_scope_validation_and_idempotency(self):
        csrf = self.sign_in(self.inventory)
        variant_path = f"variants/{self.variant.pk}/"
        self.assertEqual(self.client.get(PREFIX + variant_path).status_code, 200)
        self.assertEqual(self.client.get(PREFIX + "orders/").status_code, 403)
        adjustments = {"expected": 12, "stock": 10, "reason": "count"}
        self.assertEqual(self.mutate(variant_path + "stock/", {**adjustments, "stock": -2}, csrf).status_code, 400)
        key = uuid4()
        first = self.mutate(variant_path + "stock/", adjustments, csrf, key)
        self.assertEqual(first.status_code, 200, first.data)
        replay = self.mutate(variant_path + "stock/", adjustments, csrf, key)
        self.assertEqual(replay.data, first.data)
        conflict = self.mutate(variant_path + "stock/", {**adjustments, "stock": 7}, csrf, key)
        self.assertEqual(conflict.data["code"], "idempotency_conflict")
        stale = self.mutate(variant_path + "stock/", adjustments, csrf)
        self.assertEqual(stale.data["code"], "stale_stock")
        self.assertEqual(self.client.get(PREFIX + "audit/inventory/").data["count"], 1)
        self.assertEqual(self.mutate(variant_path + "price/", {}, csrf).status_code, 403)

    def test_generic_variant_edit_cannot_bypass_price_and_stock_operations(self):
        csrf = self.sign_in()
        url = f"{PREFIX}variants/{self.variant.pk}/"
        version = self.client.get(url)["ETag"]
        invalid = self.client.patch(
            url, {"price": "1.00", "stock_qty": 999}, format="json", HTTP_IF_MATCH=version, **csrf,
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(set(invalid.data["fields"]), {"price", "stock_qty"})
        changed = self.mutate(f"variants/{self.variant.pk}/price/", {
            "expected_price": "100.00", "expected_compare_at_price": None,
            "price": "80.00", "compare_at_price": "100.00",
        }, csrf)
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(changed.data["price"], "80.00")

    def test_finance_permission_is_checked_before_replay_and_contacts_are_masked(self):
        owner_csrf = self.sign_in()
        path = f"orders/{self.order.pk}/"
        key = uuid4()
        payment = {"operation": "verify_payment", "payment_reference": "fixture-reference"}
        self.assertEqual(self.mutate(path + "transition/", payment, owner_csrf, key).status_code, 403)
        finance_csrf = self.sign_in(self.finance)
        first = self.mutate(path + "transition/", payment, finance_csrf, key)
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(self.mutate(path + "transition/", payment, finance_csrf, key).data, first.data)
        self.assertEqual(self.client.get(PREFIX + path).data["contact"], {"phone": "•••12"})
        self.assertEqual(OrderEvent.objects.filter(order=self.order, kind="verify_payment").count(), 1)
        owner_csrf = self.sign_in()
        self.assertEqual(self.mutate(path + "transition/", payment, owner_csrf, key).status_code, 403)
        self.assertEqual(self.client.get(PREFIX + path + "audit/").data["count"], 0)
        self.assertEqual(self.mutate(path + "transition/", {"operation": "cancelled"}, owner_csrf).status_code, 409)

    def test_stale_and_escalating_role_edits_are_rejected(self):
        csrf = self.sign_in()
        role_url = f"staff/{self.manager.pk}/roles/"
        body = {"roles": ["finance"], "enabled": True, "expected_roles": ["manager"], "expected_enabled": True}
        forbidden = self.mutate(role_url, {**body, "roles": ["owner"]}, csrf)
        self.assertEqual(forbidden.status_code, 400)
        changed = self.mutate(role_url, body, csrf)
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(changed.data["roles"], ["finance"])
        self.assertEqual(self.mutate(role_url, body, csrf).data["code"], "stale_roles")

    def test_public_identity_size_chart_and_timeline_preserve_privacy(self):
        store = StoreIdentity.objects.create(pk=1, public_id=uuid4())
        StorefrontBrand.objects.create(audiences=["women"])
        csrf = self.sign_in()
        chart = self.mutate("size-charts/", {
            "product": self.product.pk, "columns": ["Size", "Chest"], "rows": [["M", "92"]],
        }, csrf)
        self.assertEqual(chart.status_code, 201, chart.data)
        customer = APIClient()
        customer.force_login(self.customer)
        identity = customer.get("/api/store/").json()
        self.assertEqual(identity, {"id": str(store.public_id), "languages": ["ru", "uz"], "directions": ["women"]})
        details = customer.get(f"/api/products/{self.product.pk}/").data
        self.assertEqual(details["size_chart"], {"unit": "cm", "columns": ["Size", "Chest"], "rows": [["M", "92"]]})
        OrderEvent.objects.create(order=self.order, kind="created", status="created", note="private note")
        OrderEvent.objects.create(order=self.order, kind="financial_case_opened", status="created")
        url = f"/api/orders/{self.order.pk}/timeline/"
        timeline = customer.get(url)
        self.assertEqual(timeline.status_code, 200)
        self.assertEqual([event["kind"] for event in timeline.data["events"]], ["created"])
        self.assertNotIn("note", timeline.data["events"][0])
        another = User.objects.create_user("other-customer")
        TelegramProfile.objects.create(user=another, telegram_id=411)
        customer.force_login(another)
        self.assertEqual(customer.get(url).status_code, 404)


class ConcurrentSellerOperationTests(TransactionTestCase):
    def test_parallel_stock_replay_applies_once(self):
        provision_roles()
        employee = staff("inventory")
        category = Category.objects.create(name="Clothing", slug="clothing")
        product = Product.objects.create(name="Shirt", category=category)
        variant = ProductVariant.objects.create(product=product, sku="SH-1", price=100, stock_qty=12)
        barrier = Barrier(2)
        key = str(uuid4())

        def update():
            close_old_connections()
            try:
                client = APIClient(enforce_csrf_checks=True)
                csrf = login(client, employee).data["csrf_token"]
                barrier.wait(timeout=10)
                result = client.post(
                    f"{PREFIX}variants/{variant.pk}/stock/",
                    {"expected": 12, "stock": 10, "reason": "count"}, format="json",
                    HTTP_X_CSRFTOKEN=csrf, HTTP_IDEMPOTENCY_KEY=key,
                )
                return result.status_code, result.data
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as threads:
            a, b = [threads.submit(update) for _ in range(2)]
            first, second = a.result(timeout=20), b.result(timeout=20)
        self.assertEqual(first, second)
        self.assertEqual(first[0], 200, first[1])
        variant.refresh_from_db()
        self.assertEqual(variant.stock_qty, 10)
