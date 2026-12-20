from getpass import getpass

from django.contrib.auth.models import Group, User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from store.models import StoreSettings, StorefrontBrand
from store.services.store_identity import initialize_store_identity
from store.services.store_roles import group_name, provision_roles


class Command(BaseCommand):
    help = "Bind this database to the configured store and provision default roles."

    def add_arguments(self, parser):
        parser.add_argument("--name")
        parser.add_argument("--owner")

    @transaction.atomic
    def handle(self, *args, **options):
        try:
            identity = initialize_store_identity()
            provision_roles()
        except ImproperlyConfigured as error:
            raise CommandError(str(error)) from error

        StoreSettings.objects.get_or_create(pk=1)
        if options["name"]:
            StorefrontBrand.objects.get_or_create(pk=1, defaults={"name": options["name"]})
        username = options["owner"]
        if username:
            owner_group = Group.objects.get(name=group_name("owner"))
            if not owner_group.user_set.filter(username=username).exists():
                if owner_group.user_set.exists() or User.objects.filter(username=username).exists():
                    raise CommandError("Initial owner already provisioned or username already exists")
                owner = User(username=username, is_staff=True)
                owner.full_clean(exclude=("password",))
                password = getpass("Owner password: ")
                if password != getpass("Repeat owner password: "):
                    raise CommandError("Passwords differ")
                try:
                    validate_password(password, owner)
                except ValidationError as error:
                    raise CommandError("; ".join(error.messages)) from error
                owner.set_password(password)
                owner.save()
                owner.groups.add(owner_group)
        if options["verbosity"]:
            self.stdout.write(f"Provisioned {identity.public_id}")
