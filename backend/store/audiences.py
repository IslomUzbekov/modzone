from django.core.exceptions import ValidationError
from django.db import models


class Audience(models.TextChoices):
    WOMEN = "women", "Женщины"
    MEN = "men", "Мужчины"
    CHILDREN = "children", "Дети"


def validate_audiences(value):
    if not isinstance(value, list) or any(item not in Audience.values for item in value):
        raise ValidationError("Выберите аудиторию из списка.")
