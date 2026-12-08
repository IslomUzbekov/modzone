# apps/users/models.py
from django.contrib.auth.models import AbstractUser

# from django.db import models


class CustomUser(AbstractUser):
    # Добавьте любые дополнительные поля, которые могут понадобиться в будущем
    # Например:
    # phone_number = models.CharField(max_length=15, blank=True, null=True)
    # address = models.TextField(blank=True, null=True)
    # is_subscribed = models.BooleanField(default=True)

    # Если вы не добавляете новые поля прямо сейчас,
    # достаточно просто унаследоваться от AbstractUser:
    pass

    def __str__(self):
        return self.username

# Примечание: Мы пока не определяем UserProfiles и Addresses здесь.
# Они будут связаны с CustomUser, но будут отдельными моделями,
# чтобы соблюсти SRP - модель пользователя отвечает за аутентификацию
# и базовые данные, а профиль и адреса - за дополнительную информацию.
