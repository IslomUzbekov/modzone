from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import favorites, orders, preferences, reviews, storefront, telegram_auth
from .views.catalog import CategoryViewSet, ProductViewSet

app_name = 'store'
router = SimpleRouter()
router.register('categories', CategoryViewSet, basename='category')
router.register('products', ProductViewSet, basename='product')
urlpatterns = router.urls + [
    path("seller/v1/", include("store.seller_urls")),
    path("store/", storefront.store_identity),
    path("storefront/", storefront.storefront),
    path("products/<int:product_id>/reviews/", reviews.review_list),
    path("products/<int:product_id>/reviews/mine/", reviews.own_review),
    path("products/<int:product_id>/reviews/mine/photos/", reviews.own_photo),
    path("products/<int:product_id>/reviews/mine/photos/<int:photo_id>/", reviews.own_photo),
    path("review-photos/<int:photo_id>/", reviews.review_photo, name="review-photo"),
    path("favorites/", favorites.favorites),
    path("favorites/<int:product_id>/", favorites.favorite),
    path("catalog/options/", storefront.catalog_options),
    path("checkout/options/", orders.checkout_options),
    path("orders/", orders.orders),
    path("orders/receipt/", orders.order_receipt),
    path("auth/preferences/", preferences.preferences),
    path("orders/<int:pk>/", orders.order_detail),
    path("orders/<int:pk>/timeline/", orders.order_timeline),
    path("auth/session/", telegram_auth.session),
    path("auth/welcome/", telegram_auth.complete_welcome),
    path("auth/telegram/", telegram_auth.mini_login),
    path("auth/logout/", telegram_auth.sign_out),
    path("auth/oidc/start/", telegram_auth.oidc_start),
    path("auth/oidc/callback/", telegram_auth.oidc_callback),
]
