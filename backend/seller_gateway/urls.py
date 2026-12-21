from django.http import JsonResponse
from django.urls import path
from . import views

urlpatterns = [
    path("health/live/", lambda request: JsonResponse({"live": True})),
    path("v1/webhook/", views.webhook),
    path("v1/store/<str:action>/", views.store_command),
]
