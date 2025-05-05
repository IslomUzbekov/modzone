# Импортируем admin views — читаемо и удобно
from .admin_views import (
    AdminCategoryViewSet,
    AdminOrderViewSet,
    AdminProductViewSet,
)

__all__ = [
    'AdminOrderViewSet',
    'AdminCategoryViewSet',
    'AdminProductViewSet'
]
