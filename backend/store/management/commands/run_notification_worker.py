import json
import signal
from threading import Event

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import OperationalError, close_old_connections

from store.services.notification_delivery import dispatch_one
from store.services.store_identity import require_store_identity


class Command(BaseCommand):
    help = "Process committed notifications with bounded retry and graceful shutdown."

    def handle(self, *args, **options):
        require_store_identity()
        if not getattr(settings, "MODZONE_DEMO_NOTIFY", True):
            self.stdout.write('{"event":"notification_worker_disabled"}')
            return
        stopping = Event()
        for signum in (signal.SIGINT, signal.SIGTERM):
            signal.signal(signum, lambda *_: stopping.set())
        self.stdout.write('{"event":"notification_worker_started"}')
        while not stopping.is_set():
            close_old_connections()
            try:
                if dispatch_one():
                    continue
            except OperationalError:
                self.stderr.write(json.dumps({"event": "notification_database_unavailable"}))
                stopping.wait(5)
            else:
                stopping.wait(2)
