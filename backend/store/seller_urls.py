from django.urls import path

from .views import seller_auth, seller_catalog, seller_orders, seller_telegram

urlpatterns = [
    path("session/", seller_auth.session),
    path("identity/", seller_auth.identity),
    path("telegram/login/", seller_telegram.login),
    path("telegram/link/", seller_telegram.link),
    path("telegram/summary/", seller_telegram.summary),
    path("staff/<int:pk>/telegram-invitation/", seller_telegram.invite),
    path("login/", seller_auth.login),
    path("logout/", seller_auth.logout),
    path("sessions/revoke/", seller_auth.logout, {"all_sessions": True}),
    path("settings/", seller_catalog.StoreConfig.as_view(), {"kind": "settings"}),
    path("brand/", seller_catalog.StoreConfig.as_view(), {"kind": "brand"}),
    path("variants/<int:pk>/price/", seller_catalog.VariantOperation.as_view(), {"operation": "price"}),
    path("variants/<int:pk>/stock/", seller_catalog.VariantOperation.as_view(), {"operation": "stock"}),
    path("orders/", seller_orders.Orders.as_view()),
    path("orders/<int:pk>/", seller_orders.Orders.as_view()),
    path("orders/<int:pk>/transition/", seller_orders.OrderOperation.as_view(), {"kind": "transition"}),
    path("orders/<int:pk>/refund/", seller_orders.OrderOperation.as_view(), {"kind": "refund"}),
    path("orders/<int:pk>/reconciliation/", seller_orders.OrderOperation.as_view(), {"kind": "reconciliation"}),
    path("orders/<int:pk>/audit/", seller_orders.Audit.as_view(), {"kind": "orders"}),
    path("orders/<int:pk>/financial/", seller_orders.OrderFinancialRecords.as_view()),
    path("review-photos/<int:pk>/", seller_catalog.SellerReviewPhoto.as_view(), name="seller-review-photo"),
    path("reports/financial/", seller_orders.FinancialReport.as_view()),
    path("staff/", seller_orders.Staff.as_view()),
    path("staff/<int:pk>/roles/", seller_orders.Staff.as_view()),
    path("audit/roles/", seller_orders.Audit.as_view(), {"kind": "roles"}),
    path("audit/inventory/", seller_orders.Audit.as_view(), {"kind": "inventory"}),
]

for resource in seller_catalog.RESOURCES:
    urlpatterns.extend((
        path(f"{resource}/", seller_catalog.CatalogResource.as_view(), {"resource": resource}),
        path(f"{resource}/<int:pk>/", seller_catalog.CatalogResource.as_view(), {"resource": resource}),
    ))
