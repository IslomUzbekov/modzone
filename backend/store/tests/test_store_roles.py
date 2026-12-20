from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import Group, Permission, User
from django.test import TestCase

from store.admin import ProductVariantForm
from store.models import OrderEvent, ProductVariant, RoleChange, StoreSettings
from store.services.checkout import OrderError, place_order
from store.services.store_roles import provision_roles, set_staff_roles
from store.tests.test_checkout_orders import payload, setup_catalog


class StoreRoleTests(TestCase):
    def setUp(self):
        provision_roles()
        self.admin = User.objects.create_superuser("bootstrap")

    def staff_role(self, username, *roles):
        user = User.objects.create_user(username, is_staff=True)
        set_staff_roles(user.pk, self.admin, roles, True)
        return User.objects.get(pk=user.pk)

    def test_role_matrix(self):
        platform = self.staff_role("platform", "platform")
        owner = self.staff_role("owner", "owner")
        manager = self.staff_role("manager", "manager")
        inventory = self.staff_role("inventory", "inventory")
        finance = self.staff_role("finance", "finance")
        customer = User.objects.create_user("customer")
        cases = (
            (platform, ("view_rolechange",), ("view_order", "view_customer_contacts", "assign_store_roles")),
            (owner, ("change_storesettings", "assign_store_roles", "change_variant_price", "adjust_variant_stock",
                     "request_refund", "anonymize_customer"),
             ("confirm_payment", "confirm_refund")),
            (manager, ("change_product", "change_order", "view_active_customer_contacts", "request_refund",
                       "change_productreview"), ("change_storesettings", "confirm_payment", "change_variant_price",
                                                 "adjust_variant_stock", "assign_store_roles")),
            (inventory, ("view_productvariant", "adjust_variant_stock"), ("change_order", "change_variant_price")),
            (finance, ("view_order", "confirm_payment", "confirm_refund", "reconcile_refund", "view_financial_report"),
             ("change_order", "view_customer_contacts", "assign_store_roles")),
            (customer, (), ("view_order", "confirm_payment", "view_financial_report")),
        )
        for actor, allowed, forbidden in cases:
            with self.subTest(actor=actor.username):
                self.assertTrue(all(actor.has_perm(f"store.{permission}") for permission in allowed))
                self.assertFalse(any(actor.has_perm(f"store.{permission}") for permission in forbidden))

    def test_role_provisioning_is_idempotent_and_revocation_is_immediate_on_new_request(self):
        owner = self.staff_role("owner", "owner")
        worker = self.staff_role("worker", "inventory")
        before = Group.objects.count()
        provision_roles()
        self.assertEqual(Group.objects.count(), before)
        set_staff_roles(worker.pk, owner, ("finance",), True)
        refreshed = User.objects.get(pk=worker.pk)
        self.assertTrue(refreshed.has_perm("store.confirm_payment"))
        self.assertFalse(refreshed.has_perm("store.adjust_variant_stock"))
        self.assertTrue(RoleChange.objects.filter(actor=owner, employee=worker).exists())
        with self.assertRaisesMessage(OrderError, "forbidden"):
            set_staff_roles(owner.pk, owner, ("finance",), True)
        with self.assertRaisesMessage(OrderError, "forbidden"):
            set_staff_roles(worker.pk, owner, ("platform", "owner"), True)

    def test_builtin_user_and_group_editor_cannot_grant_elevated_access(self):
        owner = self.staff_role("owner", "owner")
        owner.user_permissions.add(*Permission.objects.filter(codename__in=("change_user", "change_group")))
        group = Group.objects.get(name="Modzone / Store Owner")
        self.client.force_login(owner)
        self.assertEqual(self.client.post(f"/admin/auth/user/{owner.pk}/change/", {"is_superuser": True}).status_code, 403)
        self.assertEqual(self.client.post(f"/admin/auth/group/{group.pk}/change/", {"name": group.name}).status_code, 403)
        self.assertFalse(User.objects.get(pk=owner.pk).is_superuser)

    def test_inventory_write_uses_reason_and_rejects_manager(self):
        _, variant, _ = setup_catalog()
        manager = self.staff_role("manager", "manager")
        inventory = self.staff_role("inventory", "inventory")
        url = f"/admin/store/productvariant/{variant.pk}/stock/"
        self.client.force_login(manager)
        self.assertEqual(self.client.post(url, {"stock": 9, "expected": 3, "reason": "count"}).status_code, 403)
        self.client.force_login(inventory)
        self.assertEqual(self.client.post(url, {"stock": 9, "expected": 3, "reason": "count"}).status_code, 302)
        self.assertEqual(self.client.post(url, {"stock": 8, "expected": 3, "reason": "count"}).status_code, 200)
        variant.refresh_from_db()
        self.assertEqual(variant.stock_qty, 9)


    def test_finance_can_confirm_payment_but_cannot_process_orders(self):
        _, variant, buyer = setup_catalog()
        StoreSettings.objects.update(transfer_enabled=True, transfer_instructions="Fixture")
        order, _ = place_order(buyer, uuid4(), payload(variant, 1, payment_method="transfer"))
        OrderEvent.objects.create(order=order, kind="operational_note", status=order.status, note="Private fixture note")
        finance = self.staff_role("finance", "finance")
        self.client.force_login(finance)
        change = f"/admin/store/order/{order.pk}/change/"
        response = self.client.get(change)
        self.assertNotContains(response, order.phone)
        self.assertNotContains(response, "Private fixture note")
        self.assertContains(self.client.get(change), "•••" + order.phone[-2:])
        url = f"/admin/store/order/{order.pk}/operations/"
        self.assertEqual(self.client.post(url, {"operation": "confirmed"}).status_code, 403)
        self.assertEqual(self.client.post(url, {
            "operation": "verify_payment", "payment_reference": "fixture-finance",
        }).status_code, 302)
        order.refresh_from_db()
        self.assertEqual((order.status, order.payment_status), ("created", "verified"))

    def test_manager_cannot_override_price_or_stock_in_product_inline(self):
        product, variant, _ = setup_catalog()
        manager = self.staff_role("manager", "manager")
        self.client.force_login(manager)
        url = f"/admin/store/product/{product.pk}/change/"
        clean_sku = ProductVariantForm.clean_sku

        def stock_changed_after_form_load(form):
            ProductVariant.objects.filter(pk=variant.pk).update(stock_qty=2)
            return clean_sku(form)

        with patch.object(ProductVariantForm, "clean_sku", stock_changed_after_form_load):
            response = self.client.post(url, {
                "name": "Edited title", "category": product.category_id, "is_published": "on",
                "variants-TOTAL_FORMS": 1, "variants-INITIAL_FORMS": 1,
                "variants-0-id": variant.pk, "variants-0-product": product.pk,
                "variants-0-sku": variant.sku, "variants-0-size": "L", "variants-0-color": variant.color,
                "variants-0-is_active": "on", "variants-0-price": "1.00", "variants-0-stock_qty": "99",
                "images-TOTAL_FORMS": 0, "images-INITIAL_FORMS": 0,
            })
        self.assertEqual(response.status_code, 302)
        variant.refresh_from_db()
        product.refresh_from_db()
        self.assertEqual((str(variant.price), variant.stock_qty, product.name), ("12.35", 2, "Edited title"))
