from django.core.management.base import BaseCommand

from store.services.store_roles import provision_roles


class Command(BaseCommand):
    help = "Provision Modzone role groups without assigning employees."

    def handle(self, *args, **options):
        provision_roles()
        self.stdout.write("Modzone role groups synchronized.")
