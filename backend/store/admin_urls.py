
from rest_framework.routers import DefaultRouter

from store.views.admin import (
    AdminCategoryViewSet,
    AdminOrderViewSet,
    AdminProductViewSet,
)

router = DefaultRouter()
router.register(
    r'admin/categories', AdminCategoryViewSet, basename='admin-category'
    )
router.register(
    r'admin/products', AdminProductViewSet, basename='admin-product'
    )
router.register(
    r'admin/orders', AdminOrderViewSet, basename='admin-order'
    )

urlpatterns = router.urls
