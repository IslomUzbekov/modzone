from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('store.urls')),          # клиентские маршруты
    path('api/', include('store.admin_urls')),    # админские маршруты
]
