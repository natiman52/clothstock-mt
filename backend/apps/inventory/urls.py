from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    CategoryViewSet,
    StoreViewSet,
    ProductViewSet,
    ProductImageViewSet,
    ShopBannerViewSet,
    VariantViewSet,
    StoreInventoryViewSet,
    ServerEventViewSet,
    SyncEventViewSet,
    StockLedgerEntryViewSet,
    SaleViewSet,
    SaleItemViewSet,
    OrganizationSettingsView,
    BarcodeLookupView,
    BarcodeQueueView,
    BarcodePrintConfirmView,
    QzCertificateView,
    QzSetupView,
    QzSignView,
    DiscountViewSet,
    CreditPaymentViewSet,
    CustomerAccountViewSet,
    SyncPullView,
    SyncPushView,
    SyncRegisterView,
    SyncStateView,
    ServerEventExportView,
    SyncBundleView,
    AnalyticsSummaryView,
)

app_name = 'inventory'

router = DefaultRouter()
router.register(r'categories',   CategoryViewSet,       basename='category')
router.register(r'stores',        StoreViewSet,          basename='store')
router.register(r'products',      ProductViewSet,        basename='product')
router.register(r'product-images', ProductImageViewSet,  basename='product-image')
router.register(r'shop-banners',  ShopBannerViewSet,    basename='shop-banner')
router.register(r'variants',      VariantViewSet,        basename='variant')
router.register(r'inventory',     StoreInventoryViewSet, basename='inventory')
router.register(r'server-events', ServerEventViewSet,    basename='server-event')
router.register(r'sync-events',   SyncEventViewSet,      basename='sync-event')
router.register(r'ledger',        StockLedgerEntryViewSet, basename='stock-ledger')
router.register(r'sales',         SaleViewSet,           basename='sale')
router.register(r'sale-items',    SaleItemViewSet,       basename='sale-item')
router.register(r'discounts',     DiscountViewSet,       basename='discount')
router.register(r'credit-payments', CreditPaymentViewSet, basename='credit-payment')
router.register(r'customers',     CustomerAccountViewSet, basename='customer-account')

urlpatterns = [
    # Dedicated Analytics KPI Summary Endpoint
    path('analytics/summary/', AnalyticsSummaryView.as_view(), name='analytics-summary'),
    path('settings/', OrganizationSettingsView.as_view(), name='organization-settings'),
    path('barcode/lookup/', BarcodeLookupView.as_view(), name='barcode-lookup'),
    path('barcodes/queue/', BarcodeQueueView.as_view(), name='barcode-queue'),
    path('barcodes/printed/', BarcodePrintConfirmView.as_view(), name='barcode-printed'),
    path('barcodes/qz/certificate/', QzCertificateView.as_view(), name='qz-certificate'),
    path('barcodes/qz/setup/', QzSetupView.as_view(), name='qz-setup'),
    path('barcodes/qz/sign/', QzSignView.as_view(), name='qz-sign'),
    # Dedicated Synchronization Endpoints
    path('sync/pull/',   SyncPullView.as_view(),   name='sync-pull'),
    path('sync/push/',   SyncPushView.as_view(),   name='sync-push'),
    path('sync/bundle/', SyncBundleView.as_view(), name='sync-bundle'),
    path('sync/register/', SyncRegisterView.as_view(), name='sync-register'),
    path('sync/state/', SyncStateView.as_view(), name='sync-state'),
    path('sync/events/export/', ServerEventExportView.as_view(), name='sync-events-export'),
    # ViewSet routes
    path('', include(router.urls)),
]
