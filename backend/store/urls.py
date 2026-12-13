from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import favorites, orders, preferences, storefront, telegram_auth
from .views.catalog import CategoryViewSet, ProductViewSet

app_name = 'store'
router = SimpleRouter()
router.register('categories', CategoryViewSet, basename='category')
router.register('products', ProductViewSet, basename='product')
urlpatterns = router.urls + [
    path("storefront/", storefront.storefront),
    path("favorites/", favorites.favorites),
    path("favorites/<int:product_id>/", favorites.favorite),
    path("catalog/options/", storefront.catalog_options),
    path("checkout/options/", orders.checkout_options),
    path("orders/", orders.orders),
    path("auth/preferences/", preferences.preferences),
    path("orders/<int:pk>/", orders.order_detail),
    path("auth/session/", telegram_auth.session),
    path("auth/telegram/", telegram_auth.mini_login),
    path("auth/logout/", telegram_auth.sign_out),
    path("auth/oidc/start/", telegram_auth.oidc_start),
    path("auth/oidc/callback/", telegram_auth.oidc_callback),
]
