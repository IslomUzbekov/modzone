import time

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from store.models import SellerOrderDispatch, SellerTelegramLink
from store.services.store_roles import has_staff_permission
from store.views.seller_auth import seller_enabled
from store.views.seller_telegram import GatewayUnavailable, gateway_command, gateway_enabled


def dispatch():
    if not gateway_enabled():
        return False
    with transaction.atomic():
        item = SellerOrderDispatch.objects.select_for_update(skip_locked=True).filter(
            sent_at__isnull=True,
        ).order_by("pk").first()
        if not item:
            return False
        links = SellerTelegramLink.objects.select_related("employee").order_by("employee_id")
        for link in links:
            if seller_enabled(link.employee) and has_staff_permission(link.employee, "store.view_order"):
                gateway_command("notify", {"order": item.event.order_id, "telegram_id": link.telegram_id})
        item.sent_at = timezone.now()
        item.save(update_fields=("sent_at",))
    return True


class Command(BaseCommand):
    help = "Deliver new-order staff notifications through the authorized Seller gateway."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")

    def handle(self, *args, **options):
        while True:
            try:
                worked = dispatch()
            except GatewayUnavailable:
                worked = False
            if options["once"]:
                return
            if not worked:
                time.sleep(10)
