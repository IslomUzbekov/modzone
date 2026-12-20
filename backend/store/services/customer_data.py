from uuid import uuid4

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Q

from store.models import CustomerAnonymization, Favorite, Order, OrderNotification, ProductReview, Refund, TelegramProfile
from store.services.checkout import OrderError
from store.services.order_lifecycle import TERMINAL


def can_anonymize(actor):
    return bool(actor and actor.is_authenticated and actor.is_active and actor.is_staff
                and actor.has_perm("store.anonymize_customer"))


def can_view_customer_contacts(actor):
    return bool(actor and actor.is_authenticated and actor.is_active and actor.is_staff
                and actor.has_perm("store.view_customer_contacts"))


@transaction.atomic
def anonymize_customer(customer_id, actor, reason):
    if not can_anonymize(actor):
        raise OrderError("forbidden")
    if reason not in CustomerAnonymization.Reason.values:
        raise OrderError("invalid_anonymization_reason")

    customer = User.objects.select_for_update().get(pk=customer_id)
    if customer.is_staff or customer.is_superuser or customer.pk == actor.pk:
        raise OrderError("not_customer")
    if hasattr(customer, "anonymization"):
        return customer.anonymization

    orders = Order.objects.filter(user=customer)
    # Checkout locks the same customer before reserving stock. Lifecycle writes lock orders.
    list(orders.select_for_update().order_by("pk").values_list("pk", flat=True))
    if (orders.exclude(status__in=TERMINAL).exists()
            or orders.filter(
                Q(payment_status=Order.PaymentStatus.REFUND_PENDING)
                | Q(status__in=(Order.Status.CANCELLED, Order.Status.REFUSED, Order.Status.FAILED),
                    payment_status=Order.PaymentStatus.VERIFIED)
                | (Q(status=Order.Status.DELIVERED, total_price__gt=0)
                   & ~Q(payment_status__in=(Order.PaymentStatus.VERIFIED, Order.PaymentStatus.REFUNDED)))
                | Q(financial_cases__resolved_at__isnull=True, financial_cases__isnull=False)
                | Q(refunds__state__in=(Refund.State.PENDING, Refund.State.UNCERTAIN))
            ).exists()):
        raise OrderError("customer_orders_unsettled")

    profile = TelegramProfile.objects.select_for_update().filter(user=customer).first()
    if profile:
        notifications = OrderNotification.objects.filter(recipient=profile)
        list(notifications.select_for_update().order_by("pk").values_list("pk", flat=True))
        if notifications.filter(state=OrderNotification.State.SENDING).exists():
            raise OrderError("customer_notification_in_flight")
        notifications.filter(state=OrderNotification.State.PENDING).update(state=OrderNotification.State.DISCARDED)
        TelegramProfile.objects.filter(pk=profile.pk).update(
            telegram_id=None, browser_subject=None, welcome_completed=False, can_message=False,
            notify_confirmation=False, notify_status=False, notify_delivery=False, notify_marketing=False,
        )

    orders.update(customer_name="", phone="", address="", comment="", delivery_note="", request_digest="")
    ProductReview.objects.filter(customer=customer).delete()
    Favorite.objects.filter(user=customer).delete()
    customer.username = f"anonymized_{uuid4().hex}"
    customer.first_name = customer.last_name = customer.email = ""
    customer.last_login = None
    customer.is_active = False
    customer.set_unusable_password()
    customer.save(update_fields=("username", "first_name", "last_name", "email", "last_login", "is_active", "password"))
    customer.groups.clear()
    customer.user_permissions.clear()
    return CustomerAnonymization.objects.create(customer=customer, actor=actor, reason=reason)
