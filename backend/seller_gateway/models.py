from django.db import models


class Route(models.Model):
    store = models.UUIDField()
    telegram_id = models.PositiveBigIntegerField(db_index=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("store", "telegram_id"), name="unique_seller_gateway_route")]


class Proof(models.Model):
    digest = models.CharField(primary_key=True, max_length=64)
    expires_at = models.DateTimeField(db_index=True)


class Ticket(models.Model):
    digest = models.CharField(primary_key=True, max_length=64)
    store = models.UUIDField()
    telegram_id = models.PositiveBigIntegerField()
    origin = models.CharField(max_length=250)
    audience = models.CharField(max_length=12)
    expires_at = models.DateTimeField(db_index=True)
    used_at = models.DateTimeField(null=True)


class Delivery(models.Model):
    store = models.UUIDField()
    order = models.PositiveBigIntegerField()
    telegram_id = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("store", "order", "telegram_id"), name="unique_gateway_delivery")]


class WebhookUpdate(models.Model):
    id = models.PositiveBigIntegerField(primary_key=True)
    created_at = models.DateTimeField(auto_now_add=True)
