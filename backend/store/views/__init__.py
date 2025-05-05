# Импортируем все вьюхи по категориям — читаемо и удобно

from .cart_views import (
    AddToCartView,
    CartView,
    RemoveFromCartView,
)
from .category_views import (
    CategoryDetailView,
    CategoryListCreateView,
)
from .order_views import (
    CreateOrderView,
    OrderDetailView,
    OrderListCreateView,
)
from .product_views import (
    ProductDetailView,
    ProductListCreateView,
)

__all__ = [
    'AddToCartView',
    'CartView',
    'CategoryDetailView',
    'CategoryListCreateView',
    'CreateOrderView',
    'OrderDetailView',
    'OrderListCreateView',
    'ProductDetailView',
    'ProductListCreateView',
    'RemoveFromCartView',
]
