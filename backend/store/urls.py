from django.urls import path

from store.views import (
    AddToCartView,
    CartView,
    CategoryDetailView,
    CategoryListCreateView,
    CreateOrderView,
    OrderDetailView,
    OrderListCreateView,
    ProductDetailView,
    ProductListCreateView,
    RemoveFromCartView,
)

urlpatterns = [
    # --- CATEGORY ---
    path('categories/',
         CategoryListCreateView.as_view(),
         name='category-list-create'),
    path('categories/<int:pk>/',
         CategoryDetailView.as_view(),
         name='category-detail'),

    # --- PRODUCT ---
    path('products/',
         ProductListCreateView.as_view(),
         name='product-list-create'),
    path('products/<int:pk>/',
         ProductDetailView.as_view(),
         name='product-detail'),

    # --- ORDER ---
    path('orders/',
         OrderListCreateView.as_view(),
         name='order-list-create'),
    path('orders/<int:pk>/',
         OrderDetailView.as_view(),
         name='order-detail'),
    path('orders/checkout/',
         CreateOrderView.as_view(),
         name='order-checkout'),

    # --- CART ---
    path('cart/',
         CartView.as_view(),
         name='cart-detail'),
    path('cart/add/',
         AddToCartView.as_view(),
         name='cart-add'),
    path('cart/remove/<int:product_id>/',
         RemoveFromCartView.as_view(),
         name='cart-remove'),
]
