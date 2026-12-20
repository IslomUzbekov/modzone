from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import User

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from store.models import StoreIdentity


class DeploymentIdentityTests(TestCase):
    def test_unprovisioned_or_wrong_database_is_unready(self):
        expected = uuid4()
        with self.settings(MODZONE_STORE_UUID=expected):
            self.assertEqual(self.client.get("/health/live/").status_code, 200)
            self.assertEqual(self.client.get("/health/ready/").status_code, 503)
            call_command("provision_store", verbosity=0)
            call_command("provision_store", verbosity=0)
            self.assertEqual(StoreIdentity.objects.get().public_id, expected)
            self.assertEqual(self.client.get("/health/ready/").status_code, 200)
        with self.settings(MODZONE_STORE_UUID=uuid4()):
            self.assertEqual(self.client.get("/health/ready/").status_code, 503)
            with self.assertRaises(CommandError):
                call_command("provision_store", verbosity=0)
        self.assertEqual(StoreIdentity.objects.get().public_id, expected)

    def test_bootstrap_owner_is_explicit_and_receives_no_confirmation_grants(self):
        with override_settings(MODZONE_STORE_UUID=uuid4()), patch(
            "store.management.commands.provision_store.getpass", return_value="fixture-owner-password-879432",
        ):
            call_command("provision_store", owner="fixture-owner", name="Fixture", verbosity=0)
            call_command("provision_store", owner="fixture-owner", name="Ignored on retry", verbosity=0)
        owner = User.objects.get(username="fixture-owner")
        self.assertTrue(owner.is_staff)
        self.assertFalse(owner.is_superuser)
        self.assertTrue(owner.has_perm("store.assign_store_roles"))
        self.assertFalse(owner.has_perm("store.confirm_payment"))
        self.assertFalse(owner.has_perm("store.confirm_refund"))
