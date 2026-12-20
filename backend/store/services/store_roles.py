from django.contrib.admin.models import CHANGE, LogEntry
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ImproperlyConfigured
from django.db import transaction

from store.models import Product, ProductVariant, RoleChange, SellerSession
from store.services.checkout import OrderError


ROLE_LABELS = {
    "platform": "Platform Admin", "owner": "Store Owner", "manager": "Store Manager",
    "inventory": "Inventory Employee", "finance": "Finance Employee", "customer": "Customer",
}
DELEGATED_ROLES = {"manager", "inventory", "finance"}
STOCK_REASONS = {"count", "receipt", "correction"}
CATALOG = {
    "add_product", "change_product", "view_product", "add_category", "change_category", "view_category",
    "add_productimage", "change_productimage", "view_productimage", "delete_productimage",
    "change_productvariant", "view_productvariant",
}
MARKETING = {
    "add_promotion", "change_promotion", "view_promotion", "add_storefrontcollection",
    "change_storefrontcollection", "view_storefrontcollection", "change_productreview", "view_productreview",
}
ROLE_PERMISSIONS = {
    "platform": {"view_rolechange"},
    "owner": CATALOG | MARKETING | {
        "change_storesettings", "view_storesettings", "change_storefrontbrand", "view_storefrontbrand",
        "add_storefrontbrand", "add_storesettings", "view_order", "change_order", "view_customer_contacts",
        "assign_store_roles", "view_rolechange", "view_financial_report", "request_refund",
        "anonymize_customer", "view_customeranonymization", "change_variant_price", "add_productvariant",
        "adjust_variant_stock",
    },
    "manager": CATALOG | MARKETING | {
        "view_order", "change_order", "view_active_customer_contacts", "view_storesettings", "view_storefrontbrand",
        "request_refund",
    },
    "inventory": {"view_productvariant", "adjust_variant_stock"},
    "finance": {
        "view_order", "view_masked_customer_contacts", "confirm_payment", "request_refund", "confirm_refund",
        "reconcile_refund", "view_financial_report",
    },
    "customer": set(),
}


def group_name(role):
    return f"Modzone / {ROLE_LABELS[role]}"


@transaction.atomic
def provision_roles():
    available = {p.codename: p for p in Permission.objects.filter(content_type__app_label="store")}
    for role, codenames in ROLE_PERMISSIONS.items():
        missing = codenames - available.keys()
        if missing:
            raise ImproperlyConfigured(f"Apply migrations before provisioning: {', '.join(sorted(missing))}")
        group, _ = Group.objects.get_or_create(name=group_name(role))
        group.permissions.set(available[name] for name in codenames)


def has_staff_permission(actor, permission):
    return bool(actor and actor.is_authenticated and actor.is_active and actor.is_staff and actor.has_perm(permission))


def roles_of(employee):
    return set(employee.groups.filter(name__in=map(group_name, ROLE_LABELS)).values_list("name", flat=True))


@transaction.atomic
def set_staff_roles(employee_id, actor, roles, enabled):
    if not has_staff_permission(actor, "store.assign_store_roles") or actor.pk == employee_id:
        raise OrderError("forbidden")
    roles = set(roles)
    allowed = set(ROLE_LABELS) - {"customer"} if actor.is_superuser else DELEGATED_ROLES
    if roles - allowed:
        raise OrderError("forbidden")
    if "platform" in roles and len(roles) != 1:
        raise OrderError("invalid_role_combination")

    employee = User.objects.select_for_update().get(pk=employee_id)
    if not employee.is_staff or employee.is_superuser:
        raise OrderError("forbidden")
    previous = roles_of(employee)
    if not actor.is_superuser and previous & {group_name("owner"), group_name("platform")}:
        raise OrderError("forbidden")
    names = {group_name(role) for role in roles}
    if "platform" in roles and (employee.user_permissions.exists()
                                 or employee.groups.exclude(name__in=previous).exists()):
        raise OrderError("invalid_role_combination")
    groups = list(Group.objects.filter(name__in=names))
    if len(groups) != len(names):
        raise OrderError("roles_not_provisioned")
    if previous == names and employee.is_active == enabled:
        return None

    employee.groups.remove(*Group.objects.filter(name__in=previous))
    employee.groups.add(*groups)
    was_enabled = employee.is_active
    employee.is_active = enabled
    employee.save(update_fields=("is_active",))
    SellerSession.objects.filter(employee=employee).delete()
    return RoleChange.objects.create(
        actor=actor, employee=employee, previous_roles=sorted(previous), roles=sorted(names),
        was_enabled=was_enabled, enabled=enabled,
    )


def audit_variant(actor, variant, action, before, after, reason=""):
    LogEntry.objects.create(
        user=actor, content_type=ContentType.objects.get_for_model(variant), object_id=str(variant.pk),
        object_repr=variant.sku[:200], action_flag=CHANGE,
        change_message=f"{action}: {before} -> {after}" + (f" ({reason})" if reason else ""),
    )


@transaction.atomic
def adjust_stock(variant_id, actor, expected, stock, reason):
    if not has_staff_permission(actor, "store.adjust_variant_stock"):
        raise OrderError("forbidden")
    if reason not in STOCK_REASONS or not 0 <= stock <= 2**31 - 1:
        raise OrderError("invalid_stock")
    product_id = ProductVariant.objects.values_list("product_id", flat=True).get(pk=variant_id)
    Product.objects.select_for_update().only("pk").get(pk=product_id)
    variant = ProductVariant.objects.select_for_update().get(pk=variant_id)
    if variant.stock_qty != expected:
        raise OrderError("stale_stock")
    if variant.stock_qty != stock:
        previous = variant.stock_qty
        variant.stock_qty = stock
        variant.save(update_fields=("stock_qty",))
        audit_variant(actor, variant, "stock", previous, stock, reason)
    return variant
