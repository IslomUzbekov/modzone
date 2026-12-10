from django.core.management.base import BaseCommand, CommandError

from store.services.notification_delivery import dispatch_one


class Command(BaseCommand):
    help = "Send committed order updates from the Telegram outbox."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=50)

    def handle(self, *args, **options):
        limit = options["limit"]
        if not 1 <= limit <= 500:
            raise CommandError("Use a limit between 1 and 500.")
        count = 0
        while count < limit and dispatch_one():
            count += 1
        self.stdout.write(f"Processed {count} notifications.")
