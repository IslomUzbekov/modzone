from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

from store.services.store_identity import require_store_identity


class Command(BaseCommand):
    help = "Reject unprovisioned, mismatched or unmigrated databases before starting the store."

    def handle(self, *args, **options):
        try:
            require_store_identity()
        except ImproperlyConfigured as error:
            raise CommandError(str(error)) from error
        executor = MigrationExecutor(connection)
        if executor.migration_plan(executor.loader.graph.leaf_nodes()):
            raise CommandError("Pending migrations; startup blocked")
