from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError, transaction

from store.models import StoreIdentity


def public_store_id():
    return StoreIdentity.objects.filter(pk=1).values_list("public_id", flat=True).first()


def require_store_identity():
    expected = getattr(settings, "MODZONE_STORE_UUID", None)
    try:
        actual = public_store_id()
    except DatabaseError as error:
        raise ImproperlyConfigured("Store identity is unavailable") from error
    if not expected or actual != expected:
        raise ImproperlyConfigured("Configured and persisted store identities do not match")
    return actual


@transaction.atomic
def initialize_store_identity():
    expected = getattr(settings, "MODZONE_STORE_UUID", None)
    if not expected:
        raise ImproperlyConfigured("Configure MODZONE_STORE_UUID before provisioning")
    row, _ = StoreIdentity.objects.get_or_create(pk=1, defaults={"public_id": expected})
    if row.public_id != expected:
        raise ImproperlyConfigured("Configured and persisted store identities do not match")
    return row
