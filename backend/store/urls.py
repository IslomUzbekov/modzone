from rest_framework.routers import SimpleRouter

from .views.catalog import CategoryViewSet, ProductViewSet

app_name = 'store'
router = SimpleRouter()
router.register('categories', CategoryViewSet, basename='category')
router.register('products', ProductViewSet, basename='product')
urlpatterns = router.urls
