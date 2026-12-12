"""Serve the existing storefront build and API from one local demo origin."""
from django.conf import settings
from django.urls import re_path
from django.views.static import serve

from .urls import urlpatterns as backend_urls

build = settings.BASE_DIR.parent / "frontend" / "demo_build"

urlpatterns = [
    *backend_urls,
    re_path(r"^(?P<path>static/(?:js|css|media)/.+|modzone\.svg)$",
            serve, {"document_root": build}),
    re_path(r"^(?:catalog|cart|checkout|orders|profile|notifications|order-success|(?:product|category)/[0-9]+)/?$|^$",
            serve, {"document_root": build, "path": "index.html"}),
]
