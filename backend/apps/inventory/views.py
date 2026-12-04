import json
import secrets
from rest_framework import viewsets, permissions, filters, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.views import APIView
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.exceptions import PermissionDenied, ValidationError
from django_filters.rest_framework import DjangoFilterBackend
from django.db import IntegrityError, transaction, models
from django.db.models import Sum, Count, F, Q, Prefetch, OuterRef, Subquery, Max, Value, DecimalField, IntegerField
from django.db.models.functions import Coalesce
from django.utils import timezone
from datetime import timedelta
from .money import CURRENCY_CODE

from .models import (
    Category,
    Store,
    Product,
    ProductImage,
    ShopBanner,
    Variant,
    StoreInventory,
    ServerEvent,
    SyncEvent,
    StoreSyncState,
    StockLedgerEntry,
    Sale,
    SaleItem,
    OrganizationSettings,
    Discount,
    CustomerAccount,
    CreditPayment,
)
from .serializers import (
    CategorySerializer,
    StoreSerializer,
    ProductSerializer,
    ProductImageSerializer,
    ShopBannerSerializer,
    VariantSerializer,
    StoreInventorySerializer,
    InventoryWorkflowSerializer,
    TransferInventorySerializer,
    AdjustInventorySerializer,
    ServerEventSerializer,
    SyncEventSerializer,
    StoreExportSerializer,
    SyncRegisterSerializer,
    SyncStateUpdateSerializer,
    StockLedgerEntrySerializer,
    SaleSerializer,
    SaleWriteSerializer,
    SaleItemSerializer,
    OrganizationSettingsSerializer,
    DiscountSerializer,
    CreditPaymentSerializer,
    CustomerAccountSerializer,
    CustomerAccountDetailSerializer,
)
from .sync_service import (
    get_server_events_for_store,
    is_storage_identifier,
    process_sync_batch,
    resolve_store,
    resolve_sync_location,
    resolve_variant,
    server_events_for_store_queryset,
)
from .signals import log_server_event
from .commerce import apply_credit_payment, settings_payload
from .pricing import money
from apps.user.views import IsAdminOrOwner
from .filters import StoreScopeFilterBackend, resolve_store_from_request
from .sync_signatures import verify_document


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.prefetch_related('products').all()
    serializer_class = CategorySerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['is_active']
    search_fields = ['name', 'code', 'description']
    ordering_fields = ['name', 'code', 'created_at']


class StoreViewSet(viewsets.ModelViewSet):
    queryset = Store.objects.all()
    serializer_class = StoreSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['is_active']
    search_fields = ['name', 'code', 'address']
    ordering_fields = ['name', 'code', 'created_at']

    def get_queryset(self):
        if not self.request.user.is_authenticated or self.request.user.is_superuser:
            return Store.objects.all()
        return self.request.user.stores.all()

    def perform_create(self, serializer):
        store = serializer.save()
        if self.request.user.is_authenticated and not self.request.user.is_superuser:
            self.request.user.stores.add(store)

    @action(detail=True, methods=['post'], url_path='assign-users')
    def assign_users(self, request, pk=None):
        """
        POST /api/stores/:id/assign-users/
        Body: { "user_ids": [1, 2], "mode": "set"|"add"|"remove" }
        Assigns workers to this store. Emits USER_STORES_UPDATED via m2m signals.
        """
        from apps.user.models import User as StaffUser
        from apps.user.serializers import UserSerializer as StaffSerializer

        store = self.get_object()
        actor = request.user
        if not actor.is_authenticated or not (
            actor.is_staff or actor.is_superuser or getattr(actor, 'status', None) == 'owner'
        ):
            return Response({'detail': 'Not allowed to assign staff.'}, status=status.HTTP_403_FORBIDDEN)
        user_ids = request.data.get('user_ids') or request.data.get('users') or []
        if not isinstance(user_ids, list):
            return Response(
                {'user_ids': ['Expected a list of user IDs.']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        mode = str(request.data.get('mode') or 'set').lower()
        users = list(StaffUser.objects.filter(pk__in=user_ids))
        if mode == 'add':
            store.assigned_users.add(*users)
        elif mode == 'remove':
            store.assigned_users.remove(*users)
        else:
            store.assigned_users.set(users)
        return Response({
            'store_id': store.id,
            'store_code': store.code,
            'assigned_users': StaffSerializer(store.assigned_users.all(), many=True).data,
        })


class ProductPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 200


class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.select_related('category').all()
    serializer_class = ProductSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    pagination_class = ProductPagination
    filter_backends = [StoreScopeFilterBackend, DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['category', 'is_active']
    search_fields = [
        'name',
        'style_code',
        'category__name',
        'category__code',
        'description',
        'variants__sku',
        'variants__barcode',
        'variants__size',
        'variants__color',
    ]
    ordering_fields = ['name', 'style_code', 'created_at']

    def get_queryset(self):
        variants_qs = Variant.objects.prefetch_related(
            Prefetch('store_inventories', queryset=StoreInventory.objects.select_related('store')),
        )
        return super().get_queryset().prefetch_related(
            Prefetch('variants', queryset=variants_qs),
            'images',
        ).distinct()


class ProductImageViewSet(viewsets.ModelViewSet):
    queryset = ProductImage.objects.select_related('product').all()
    serializer_class = ProductImageSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['product', 'is_primary']
    ordering_fields = ['sort_order', 'created_at']

    def perform_create(self, serializer):
        serializer.save()


class ShopBannerViewSet(viewsets.ModelViewSet):
    queryset = ShopBanner.objects.all()
    serializer_class = ShopBannerSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = None
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['is_active']
    ordering_fields = ['sort_order', 'created_at']

    def get_queryset(self):
        qs = super().get_queryset()
        if not self.request.user.is_authenticated:
            return qs.filter(is_active=True)
        return qs


class VariantViewSet(viewsets.ModelViewSet):
    queryset = Variant.objects.select_related('product').all()
    serializer_class = VariantSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [StoreScopeFilterBackend, DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['product', 'size', 'color', 'is_active', 'barcode_source', 'barcode_status']
    search_fields = ['sku', 'barcode', 'product__name', 'product__style_code']
    ordering_fields = ['sku', 'price', 'created_at']

    def get_queryset(self):
        return super().get_queryset().prefetch_related(
            Prefetch('store_inventories', queryset=StoreInventory.objects.select_related('store')),
        )


class StoreInventoryPagination(PageNumberPagination):
    page_size = 5
    page_size_query_param = 'page_size'
    # Enforce the stock-list response limit even when clients request larger pages.
    max_page_size = 5

    def get_paginated_response(self, data):
        total_pages = max(
            1,
            (self.page.paginator.count + self.page_size - 1) // self.page_size,
        )
        return Response({
            'count': self.page.paginator.count,
            'current_page': self.page.number,
            'total_pages': total_pages,
            'page_size': self.page_size,
            'next': self.get_next_link(),
            'previous': self.get_previous_link(),
            'results': data,
        })


class StoreInventoryViewSet(viewsets.ModelViewSet):
    """
    StoreInventory tracking. By default in multi-store mode, filters out unassigned
    central warehouse inventory so retail stores only see physical branch stock.
    Pass ?store_id=storage (or X-Store-ID: storage) to explicitly query warehouse storage.
    """
    queryset = StoreInventory.objects.select_related('store', 'variant', 'variant__product').all()
    serializer_class = StoreInventorySerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [StoreScopeFilterBackend, DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['store', 'variant']
    search_fields = [
        'store__name',
        'store__code',
        'variant__sku',
        'variant__barcode',
        'variant__size',
        'variant__color',
        'variant__product__name',
    ]
    ordering_fields = ['quantity_on_hand', 'updated_at', 'variant__product__name', 'variant__sku']
    pagination_class = StoreInventoryPagination
    exclude_storage_by_default = False

    def get_queryset(self):
        queryset = super().get_queryset()
        include_inactive = str(self.request.query_params.get('include_inactive', '')).lower()
        if include_inactive not in ('1', 'true', 'yes'):
            queryset = queryset.filter(
                variant__is_active=True,
                variant__product__is_active=True,
            ).filter(
                Q(variant__product__category__isnull=True) |
                Q(variant__product__category__is_active=True)
            )
        category_id = self.request.query_params.get('category')
        if category_id:
            if not category_id.isdigit():
                raise ValidationError({
                    'category': {
                        'code': 'invalid_id',
                        'detail': 'Category must be an integer ID.',
                    }
                })
            queryset = queryset.filter(variant__product__category_id=category_id)

        status_filter = self.request.query_params.get('stock_status')
        if status_filter == 'in-stock':
            queryset = queryset.filter(quantity_on_hand__gt=5)
        elif status_filter == 'low-stock':
            queryset = queryset.filter(quantity_on_hand__gt=0, quantity_on_hand__lte=5)
        elif status_filter == 'out-of-stock':
            queryset = queryset.filter(quantity_on_hand__lte=0)
        elif status_filter not in (None, '', 'all'):
            raise ValidationError({
                'stock_status': {
                    'code': 'invalid_choice',
                    'detail': 'Expected all, in-stock, low-stock, or out-of-stock.',
                }
            })
        return queryset

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        aggregates = queryset.aggregate(
            total_units=Sum('quantity_on_hand'),
            sku_count=Count('id'),
            attention_count=Count('id', filter=Q(quantity_on_hand__lte=5)),
            attention_low=Count('id', filter=Q(quantity_on_hand__gt=0, quantity_on_hand__lte=5)),
            attention_out=Count('id', filter=Q(quantity_on_hand__lte=0)),
        )
        attention_limit = 200
        attention_qs = queryset.filter(quantity_on_hand__lte=5).select_related(
            'store', 'variant', 'variant__product',
        ).order_by('quantity_on_hand', 'variant__sku')[:attention_limit]
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            response = self.get_paginated_response(serializer.data)
        else:
            serializer = self.get_serializer(queryset, many=True)
            response = Response(serializer.data)
        attention_count = int(aggregates['attention_count'] or 0)
        response.data['total_units'] = int(aggregates['total_units'] or 0)
        response.data['sku_count'] = int(aggregates['sku_count'] or 0)
        response.data['attention_count'] = attention_count
        response.data['attention_low'] = int(aggregates['attention_low'] or 0)
        response.data['attention_out'] = int(aggregates['attention_out'] or 0)
        response.data['attention_has_more'] = attention_count > attention_limit
        response.data['attention'] = StoreInventorySerializer(attention_qs, many=True).data
        return response

    @action(detail=False, methods=['post'], url_path='workflow')
    def workflow(self, request):
        """Create or update a stock record after validating its product/variant path."""
        serializer = InventoryWorkflowSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data

        try:
            with transaction.atomic():
                if values['action'] == 'update':
                    inventory = StoreInventory.objects.select_for_update().get(
                        pk=values['inventory'].pk
                    )
                    previous_balance = inventory.quantity_on_hand
                else:
                    inventory = StoreInventory(
                        store=values['store'],
                        variant=values['variant'],
                    )
                    previous_balance = 0

                inventory.quantity_on_hand = values['quantity_on_hand']
                inventory._skip_server_event = True
                inventory.save()
                delta = values['quantity_on_hand'] - previous_balance

                if delta or values['action'] == 'create':
                    ledger = StockLedgerEntry.objects.create(
                        store=values['store'],
                        variant=values['variant'],
                        delta=delta,
                        resulting_balance=values['quantity_on_hand'],
                        unit_price=values['variant'].price,
                        unit_cost=values['variant'].cost,
                        reason=StockLedgerEntry.Reason.STOCK_ADJUSTMENT,
                        sync_source=StockLedgerEntry.SyncSource.WEB_ADMIN,
                        notes=values['notes'] or 'Guided inventory workflow adjustment',
                    )
                    event = log_server_event(
                        f'LEDGER_{StockLedgerEntry.Reason.STOCK_ADJUSTMENT}',
                        store=values['store'],
                        payload={
                            'store_id': values['store'].pk if values['store'] else None,
                            'store_code': values['store'].code if values['store'] else 'STORAGE',
                            'variant_id': str(values['variant'].pk),
                            'variant_sku': values['variant'].sku,
                            'previous_balance': previous_balance,
                            'delta': delta,
                            'resulting_balance': values['quantity_on_hand'],
                            'reason': StockLedgerEntry.Reason.STOCK_ADJUSTMENT,
                            'ledger_id': ledger.pk,
                        },
                    )
                    ledger.server_event = event
                    ledger.save(update_fields=['server_event'])
        except IntegrityError:
            if values['action'] == 'create' and StoreInventory.objects.filter(
                store=values['store'],
                variant=values['variant'],
            ).exists():
                raise ValidationError({
                    'action': {
                        'code': 'stock_record_exists',
                        'detail': 'A stock record was created for this variant and location at the same time. Select it to update.',
                    }
                })
            raise

        return Response(
            StoreInventorySerializer(inventory).data,
            status=status.HTTP_200_OK if values['action'] == 'update' else status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['get'], url_path='storage')
    def storage(self, request):
        """
        GET /api/inventory/storage/
        Exclusively returns Central Warehouse Storage inventory (where store is null).
        """
        storage_qs = self.filter_queryset(self.get_queryset().filter(
            Q(store__isnull=True)
        ).select_related('store', 'variant', 'variant__product'))
        page = self.paginate_queryset(storage_qs)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(storage_qs, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['post'], url_path='transfer')
    def transfer(self, request):
        """
        POST /api/inventory/transfer/
        Transfers stock between Central Storage and a store, or between two stores.
        Logs two immutable StockLedgerEntry rows (decrement at origin, increment at destination)
        and broadcasts a ServerEvent.
        """
        serializer = TransferInventorySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        variant = resolve_variant({'variant': data['variant_id']})
        if not variant:
            return Response(
                {"error": f"Variant '{data['variant_id']}' not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not variant.is_active or not variant.product.is_active:
            return Response(
                {"error": f"Variant '{variant.sku}' is deactivated and cannot be transferred."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from_store_identifier = data.get('from_store')
        to_store_identifier = data.get('to_store')
        qty = data['quantity']
        notes = data.get('notes', '')

        # Resolve source store (None represents Central Warehouse Storage)
        from_store = None
        if from_store_identifier and str(from_store_identifier).lower() not in ('storage', 'warehouse', 'null', 'none'):
            from_store = resolve_store(from_store_identifier)
            if not from_store:
                return Response(
                    {"error": f"Source store '{from_store_identifier}' not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

        # Resolve destination store (None represents Central Warehouse Storage)
        to_store = None
        if to_store_identifier and str(to_store_identifier).lower() not in ('storage', 'warehouse', 'null', 'none'):
            to_store = resolve_store(to_store_identifier)
            if not to_store:
                return Response(
                    {"error": f"Destination store '{to_store_identifier}' not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

        if from_store == to_store:
            return Response(
                {"error": "Source and destination store cannot be identical."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            # 1. Deduct from source inventory
            from_inv, _ = StoreInventory.objects.select_for_update().get_or_create(
                store=from_store,
                variant=variant,
                defaults={'quantity_on_hand': 0}
            )
            from_inv.quantity_on_hand -= qty
            from_inv._skip_server_event = True
            from_inv.save(update_fields=['quantity_on_hand', 'updated_at'])

            # 2. Add to destination inventory
            to_inv, _ = StoreInventory.objects.select_for_update().get_or_create(
                store=to_store,
                variant=variant,
                defaults={'quantity_on_hand': 0}
            )
            to_inv.quantity_on_hand += qty
            to_inv._skip_server_event = True
            to_inv.save(update_fields=['quantity_on_hand', 'updated_at'])

            # 3. Create outbound StockLedgerEntry
            from_label = from_store.name if from_store else "Central Storage"
            to_label = to_store.name if to_store else "Central Storage"

            ledger_out = StockLedgerEntry.objects.create(
                store=from_store,
                variant=variant,
                delta=-qty,
                resulting_balance=from_inv.quantity_on_hand,
                unit_price=variant.price,
                unit_cost=variant.cost,
                reason=StockLedgerEntry.Reason.WAREHOUSE_TRANSFER,
                sync_source=StockLedgerEntry.SyncSource.WEB_ADMIN,
                notes=f"Transfer OUT to {to_label}. {notes}".strip(),
            )

            # 4. Create inbound StockLedgerEntry
            ledger_in = StockLedgerEntry.objects.create(
                store=to_store,
                variant=variant,
                delta=qty,
                resulting_balance=to_inv.quantity_on_hand,
                unit_price=variant.price,
                unit_cost=variant.cost,
                reason=StockLedgerEntry.Reason.WAREHOUSE_TRANSFER,
                sync_source=StockLedgerEntry.SyncSource.WEB_ADMIN,
                notes=f"Transfer IN from {from_label}. {notes}".strip(),
            )

            # 5. Broadcast ServerEvent so retail edge terminals pull the transfer
            event_payload = {
                'variant_id': str(variant.id),
                'variant_sku': variant.sku,
                'store_id': to_store.id if to_store else None,
                'store_code': to_store.code if to_store else 'STORAGE',
                'from_store_id': from_store.id if from_store else None,
                'from_store_code': from_store.code if from_store else 'STORAGE',
                'to_store_id': to_store.id if to_store else None,
                'to_store_code': to_store.code if to_store else 'STORAGE',
                'delta': qty,
                'resulting_balance': to_inv.quantity_on_hand,
                'from_balance': from_inv.quantity_on_hand,
                'to_balance': to_inv.quantity_on_hand,
            }
            transfer_event = log_server_event('STOCK_TRANSFER', store=to_store, payload=event_payload)
            ledger_in.server_event = transfer_event
            ledger_in.save(update_fields=['server_event'])

        return Response({
            "status": "success",
            "message": f"Successfully transferred {qty} units of {variant.sku} from {from_label} to {to_label}.",
            "transfer": {
                "variant_id": str(variant.id),
                "variant_sku": variant.sku,
                "quantity": qty,
                "from_store": from_label,
                "from_balance": from_inv.quantity_on_hand,
                "to_store": to_label,
                "to_balance": to_inv.quantity_on_hand,
                "server_event_seq": transfer_event.seq_id if transfer_event else None,
            }
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='adjust')
    def adjust(self, request):
        """
        POST /api/inventory/adjust/
        Adds, subtracts, or sets absolute inventory for a (store, variant).
        Records an immutable StockLedgerEntry and creates a ServerEvent.
        """
        serializer = AdjustInventorySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        variant = resolve_variant({'variant': data['variant_id']})
        if not variant:
            return Response(
                {"error": f"Variant '{data['variant_id']}' not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not variant.is_active or not variant.product.is_active:
            return Response(
                {"error": f"Variant '{variant.sku}' is deactivated and cannot be adjusted."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        store_val = data.get('store')
        target_store = None
        if store_val and str(store_val).lower() not in ('storage', 'warehouse', 'null', 'none', ''):
            target_store = resolve_store(store_val)
            if not target_store:
                return Response(
                    {"error": f"Store '{store_val}' not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

        adj_type = data['type']
        qty = data['quantity']
        reason = data['reason']
        notes = data.get('notes', '')

        with transaction.atomic():
            inv, _ = StoreInventory.objects.select_for_update().get_or_create(
                store=target_store,
                variant=variant,
                defaults={'quantity_on_hand': 0}
            )

            previous_balance = inv.quantity_on_hand
            if adj_type == 'add':
                delta = qty
                new_balance = previous_balance + delta
            elif adj_type == 'subtract':
                delta = -qty
                new_balance = previous_balance + delta
            elif adj_type == 'set':
                new_balance = qty
                delta = new_balance - previous_balance
            else:
                delta = qty
                new_balance = previous_balance + delta

            inv.quantity_on_hand = new_balance
            inv._skip_server_event = True
            inv.save(update_fields=['quantity_on_hand', 'updated_at'])

            store_label = target_store.name if target_store else "Central Storage (Warehouse)"
            ledger = StockLedgerEntry.objects.create(
                store=target_store,
                variant=variant,
                delta=delta,
                resulting_balance=new_balance,
                unit_price=variant.price,
                unit_cost=variant.cost,
                reason=reason,
                sync_source=StockLedgerEntry.SyncSource.WEB_ADMIN,
                notes=f"Admin {adj_type.upper()}: {notes}".strip() if notes else f"Admin {adj_type.upper()} ({delta:+d})",
            )

            event_payload = {
                'store_id': target_store.id if target_store else None,
                'store_code': target_store.code if target_store else 'STORAGE',
                'variant_id': str(variant.id),
                'variant_sku': variant.sku,
                'previous_balance': previous_balance,
                'delta': delta,
                'resulting_balance': new_balance,
                'reason': reason,
                'ledger_id': ledger.id,
            }
            event = log_server_event(f"LEDGER_{reason}", store=target_store, payload=event_payload)
            ledger.server_event = event
            ledger.save(update_fields=['server_event'])

        return Response({
            "status": "success",
            "message": f"Inventory updated for {variant.sku} at {store_label}: {previous_balance} -> {new_balance} ({delta:+d}).",
            "inventory": {
                "variant_id": str(variant.id),
                "variant_sku": variant.sku,
                "store_id": target_store.id if target_store else None,
                "store_name": store_label,
                "previous_balance": previous_balance,
                "delta": delta,
                "resulting_balance": new_balance,
                "ledger_id": ledger.id,
            }
        }, status=status.HTTP_200_OK)



class ServerEventViewSet(viewsets.ModelViewSet):
    """
    Replication stream endpoint for offline stores to pull new events
    since their last synchronized seq_id.
    """
    queryset = ServerEvent.objects.select_related('store').all()
    serializer_class = ServerEventSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['store', 'event_type']
    ordering_fields = ['seq_id', 'created_at']

    def get_queryset(self):
        device_id = self.request.query_params.get('device_id', '').strip()
        if not device_id:
            raise ValidationError({"device_id": "This query parameter is required."})
        state = _registered_sync_state(
            self.request,
            device_id,
            self.request.query_params.get('store_id'),
        )
        if state is None:
            raise PermissionDenied("Registered device was not found for an assigned store.")
        store = state.store
        qs = server_events_for_store_queryset(store)
        since_seq = self.request.query_params.get('since_seq')
        if since_seq is not None:
            try:
                qs = qs.filter(seq_id__gt=int(since_seq))
            except ValueError as exc:
                raise ValidationError({"since_seq": "Must be an integer."}) from exc
        return qs


class SyncEventViewSet(viewsets.ModelViewSet):
    """
    Ingestion endpoint for stores to push local sales, returns, and adjustments.
    Idempotent on event_id.
    """
    queryset = SyncEvent.objects.select_related('store').all()
    serializer_class = SyncEventSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['store', 'status', 'event_type']
    search_fields = ['event_type', 'store__name', 'store__code']
    ordering_fields = ['created_at', 'processed_at']

    def get_queryset(self):
        qs = super().get_queryset()
        if not self.request.user.is_superuser:
            qs = qs.filter(Q(store__in=self.request.user.stores.all()) | Q(store__isnull=True))
        return qs


class StockLedgerEntryViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Audit log stream for every stock change across online and offline stores.
    Automatically scoped by StoreScopeFilterBackend (X-Store-ID header / ?store_id=).
    """
    queryset = StockLedgerEntry.objects.select_related('store', 'variant', 'variant__product').all()
    serializer_class = StockLedgerEntrySerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [StoreScopeFilterBackend, DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['store', 'reason', 'sync_source', 'variant']
    search_fields = ['store__name', 'store__code', 'variant__sku', 'variant__barcode', 'notes']
    ordering_fields = ['timestamp', 'resulting_balance', 'delta']


# ─────────────────────────────────────────────────────────────────────────────
# Dedicated Synchronization Endpoints
# ─────────────────────────────────────────────────────────────────────────────

class SyncPullView(APIView):
    """Pull ordered events scoped to the authenticated registered device's store."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, *args, **kwargs):
        try:
            after_seq = int(request.query_params.get('after_seq', '0'))
            limit = int(request.query_params.get('limit', '500'))
        except (ValueError, TypeError):
            return Response(
                {"error": "after_seq and limit must be integers."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if after_seq < 0 or limit < 1:
            return Response(
                {"error": "after_seq must be non-negative and limit must be positive."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        device_id = request.query_params.get('device_id', '').strip()
        if not device_id:
            return Response({"error": "device_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        sync_state = _registered_sync_state(
            request,
            device_id,
            request.query_params.get('store_id'),
        )
        if sync_state is None:
            return Response(
                {"error": "Registered device was not found for an assigned store."},
                status=status.HTTP_403_FORBIDDEN,
            )

        events = get_server_events_for_store(
            sync_state.store, after_seq=after_seq, limit=min(limit, 1000) + 1
        )
        has_more = len(events) > min(limit, 1000)
        events = events[:min(limit, 1000)]
        serialized_events = ServerEventSerializer(events, many=True).data
        latest_seq = events[-1].seq_id if events else after_seq

        return Response({
            "status": "success",
            "store_id": _location_key(sync_state.store),
            "after_seq": after_seq,
            "latest_seq": latest_seq,
            "next_after_seq": latest_seq if has_more else None,
            "has_more": has_more,
            "count": len(events),
            "server_events": serialized_events,
        }, status=status.HTTP_200_OK)


class SyncPushView(APIView):
    """
    Push: POST /api/sync/push/
    Accepts SyncEvent batches, skips already-processed event_ids idempotently,
    applies variant inventory deltas (allowing negative balances to be flagged
    rather than blocking sales), and writes StockLedgerEntry rows.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, *args, **kwargs):
        serializer = StoreExportSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                serializer.errors,
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        store, found = resolve_sync_location(data['store_id'])
        if not found or not _user_can_access_store(request.user, store):
            return Response(
                {"error": "Export store was not found or is not assigned to this user."},
                status=status.HTTP_403_FORBIDDEN,
            )
        sync_state = StoreSyncState.objects.filter(
            store=store, device_id=data['device_id']
        ).first()
        if not sync_state or not verify_document(request.data, sync_state.device_secret):
            return Response(
                {"error": "Device is not registered or export signature is invalid."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        conflicts = []
        for event in data['pending_events']:
            existing = SyncEvent.objects.filter(event_id=event['event_id']).first()
            if existing and (
                existing.store_id != (store.pk if store else None)
                or existing.event_type != event['event_type']
                or existing.payload != event['payload']
            ):
                conflicts.append(str(event['event_id']))
        if conflicts:
            return Response(
                {"error": "Event IDs already exist with different contents.", "event_ids": conflicts},
                status=status.HTTP_409_CONFLICT,
            )

        location_key = _location_key(store)
        events = [
            {**event, "store_id": location_key, "store": location_key}
            for event in data['pending_events']
        ]
        result = process_sync_batch(
            events_data=events,
            default_store=store,
            sync_source=StockLedgerEntry.SyncSource.AUTO_SYNC,
        )
        sync_state.app_version = data['app_version']
        sync_state.last_seen_at = timezone.now()
        sync_state.save(update_fields=['app_version', 'last_seen_at', 'updated_at'])

        return Response({
            "status": "success",
            "acked_event_ids": result["acked_event_ids"],
            "processed_count": result["processed_count"],
            "skipped_count": result["skipped_count"],
            "skipped_events": result["skipped_events"],
            "errors": result["errors"],
        }, status=status.HTTP_200_OK)


def _user_can_access_store(user, store):
    if not user or not user.is_authenticated:
        return False
    if store is None:
        return True
    return user.is_superuser or user.stores.filter(pk=store.pk).exists()


def _device_states(request, device_id):
    states = StoreSyncState.objects.select_related('store').filter(device_id=device_id)
    if not request.user.is_superuser:
        states = states.filter(Q(store__in=request.user.stores.all()) | Q(store__isnull=True))
    return states


def _registered_sync_state(request, device_id, store_identifier=None):
    """Active StoreSyncState for this device, optionally pinned to a location."""
    states = _device_states(request, device_id)
    if store_identifier is not None and str(store_identifier).strip() != '':
        store, found = resolve_sync_location(store_identifier)
        if not found:
            return None
        states = (
            states.filter(store__isnull=True)
            if store is None
            else states.filter(store=store)
        )
    return states.order_by('-last_seen_at', '-updated_at', '-id').first()


def _location_key(store):
    return 'storage' if store is None else str(store.pk)


class SyncRegisterView(APIView):
    """Register a terminal and establish its per-device file-signing key."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, *args, **kwargs):
        serializer = SyncRegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        data = serializer.validated_data
        store, found = resolve_sync_location(data['store_id'])
        if not found:
            return Response({"error": "Store was not found."}, status=status.HTTP_404_NOT_FOUND)
        if not _user_can_access_store(request.user, store):
            return Response({"error": "You are not assigned to this store."}, status=status.HTTP_403_FORBIDDEN)

        lookup = StoreSyncState.objects.filter(device_id=data['device_id'], store=store)
        state = lookup.first()
        created = state is None
        if created:
            try:
                state = StoreSyncState.objects.create(
                    store=store,
                    device_id=data['device_id'],
                    device_secret=secrets.token_urlsafe(32),
                    app_version=data['app_version'],
                    last_seen_at=timezone.now(),
                )
            except IntegrityError:
                state = StoreSyncState.objects.filter(
                    device_id=data['device_id'], store=store
                ).first()
                if state is None:
                    raise
                created = False
        if not created:
            state.app_version = data['app_version']
            state.last_seen_at = timezone.now()
            state.save(update_fields=['app_version', 'last_seen_at', 'updated_at'])
        # One terminal is bound to one location at a time.
        StoreSyncState.objects.filter(device_id=data['device_id']).exclude(pk=state.pk).delete()
        latest_visible_seq = server_events_for_store_queryset(store).order_by(
            '-seq_id'
        ).values_list('seq_id', flat=True).first() or 0
        discounts = DiscountSerializer(
            Discount.objects.filter(is_active=True).prefetch_related('variants'),
            many=True,
        ).data
        return Response({
            "store_id": _location_key(store),
            "device_id": state.device_id,
            "device_secret": state.device_secret,
            "latest_seq": latest_visible_seq,
            "tax_rate_percent": str(OrganizationSettings.load().tax_rate_percent),
            "currency_code": CURRENCY_CODE,
            "discounts": discounts,
        }, status=status.HTTP_200_OK)


class SyncStateView(APIView):
    """Record a device's locally committed server-event cursor."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, *args, **kwargs):
        serializer = SyncStateUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        state = _registered_sync_state(
            request,
            data['device_id'],
            data.get('store_id'),
        )
        if state is None:
            return Response(
                {"error": "Registered device was not found for an assigned store."},
                status=status.HTTP_403_FORBIDDEN,
            )
        latest_visible_seq = server_events_for_store_queryset(state.store).order_by(
            '-seq_id'
        ).values_list('seq_id', flat=True).first() or 0
        if data['last_applied_seq'] > latest_visible_seq:
            return Response(
                {"error": "Reported cursor is ahead of the latest event for this store."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            state = StoreSyncState.objects.select_for_update().get(pk=state.pk)
            state.last_applied_seq = max(state.last_applied_seq, data['last_applied_seq'])
            if 'app_version' in data:
                state.app_version = data['app_version']
            state.last_seen_at = timezone.now()
            state.save(update_fields=[
                'last_applied_seq', 'app_version', 'last_seen_at', 'updated_at',
            ])
        return Response({"last_applied_seq": state.last_applied_seq})


class ServerEventExportView(APIView):
    """Owner-only, cursor-paginated export of server events for assigned stores."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, *args, **kwargs):
        if not request.user.is_superuser and request.user.status != 'owner':
            return Response({"error": "Only owners can export server events."}, status=status.HTTP_403_FORBIDDEN)

        store_id = request.query_params.get('store_id', 'all').strip()
        allowed_stores = request.user.stores.all()
        if store_id.lower() in ('', 'all'):
            queryset = ServerEvent.objects.all() if request.user.is_superuser else (
                ServerEvent.objects.filter(
                    Q(store__in=allowed_stores) | Q(store__isnull=True)
                )
            )
            selected_store_id = None
        elif is_storage_identifier(store_id):
            queryset = server_events_for_store_queryset(None)
            selected_store_id = None
        else:
            store = resolve_store(store_id)
            if not store:
                return Response({"error": "Store was not found."}, status=status.HTTP_404_NOT_FOUND)
            if not request.user.is_superuser and not allowed_stores.filter(pk=store.pk).exists():
                return Response({"error": "You are not assigned to this store."}, status=status.HTTP_403_FORBIDDEN)
            queryset = server_events_for_store_queryset(store)
            selected_store_id = store.pk

        try:
            after_seq = max(0, int(request.query_params.get('after_seq', 0)))
            limit = max(1, min(1000, int(request.query_params.get('limit', 500))))
        except (ValueError, TypeError):
            return Response({"error": "after_seq and limit must be integers."}, status=status.HTTP_400_BAD_REQUEST)
        queryset = queryset.filter(seq_id__gt=after_seq)
        created_after = request.query_params.get('created_after')
        created_before = request.query_params.get('created_before')
        if created_after:
            queryset = queryset.filter(created_at__gte=created_after)
        if created_before:
            queryset = queryset.filter(created_at__lte=created_before)

        events = list(queryset.order_by('seq_id')[:limit + 1])
        has_more = len(events) > limit
        events = events[:limit]
        latest_seq = events[-1].seq_id if events else after_seq
        return Response({
            "schema_version": "1.0",
            "file_type": "clothstock.server-event-export",
            "generated_at": timezone.now().isoformat(),
            "store_id": selected_store_id,
            "after_seq": after_seq,
            "latest_seq": latest_seq,
            "next_after_seq": latest_seq if has_more else None,
            "has_more": has_more,
            "count": len(events),
            "events": [
                {
                    "seq_id": event.seq_id,
                    "store_id": event.store_id,
                    "event_type": event.event_type,
                    "payload": event.payload,
                    "created_at": event.created_at.isoformat(),
                }
                for event in events
            ],
        })


class SyncBundleView(APIView):
    """
    Manual JSON Bundle: POST /api/sync/bundle/
    Accepts an exported JSON file (via multipart/form-data) or JSON payload containing
    the store's profile (store_id, last_applied_seq) and pending SyncEvents.
    Processes events idempotently with sync_source=MANUAL_FILE, and returns response
    JSON with acked event_ids plus new ServerEvents (seq_id ordered) for the store
    to import back offline.
    """
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, *args, **kwargs):
        # 1. Parse JSON from file upload or JSON request body
        bundle_data = None
        uploaded_file = request.FILES.get('file') or request.FILES.get('bundle')

        if uploaded_file:
            try:
                raw_content = uploaded_file.read().decode('utf-8')
                bundle_data = json.loads(raw_content)
            except Exception as e:
                return Response(
                    {"error": f"Failed to parse uploaded JSON file: {str(e)}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif isinstance(request.data, dict):
            bundle_data = request.data
        else:
            return Response(
                {"error": "No JSON bundle provided in request body or file upload."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        store_identifier = bundle_data.get('store_id') or bundle_data.get('store')
        store, found = resolve_sync_location(store_identifier)
        if not found:
            return Response(
                {"error": f"Store '{store_identifier}' not found in system."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _user_can_access_store(request.user, store):
            return Response(
                {"error": "You are not assigned to this store."},
                status=status.HTTP_403_FORBIDDEN,
            )

        device_id = bundle_data.get('device_id')
        if device_id:
            sync_state = StoreSyncState.objects.filter(
                store=store, device_id=device_id
            ).first()
            if not sync_state or not verify_document(bundle_data, sync_state.device_secret):
                return Response(
                    {"error": "Device is not registered or export signature is invalid."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        try:
            last_applied_seq = int(bundle_data.get('last_applied_seq', 0))
        except (ValueError, TypeError):
            return Response(
                {"error": "last_applied_seq must be a non-negative integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if last_applied_seq < 0:
            return Response(
                {"error": "last_applied_seq must be a non-negative integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pending_events = (
            bundle_data.get('pending_events')
            or bundle_data.get('events')
            or bundle_data.get('sync_events')
            or []
        )
        if not isinstance(pending_events, list):
            return Response(
                {"error": "The bundle must contain an events array."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # 2. Process pending SyncEvents idempotently
        result = process_sync_batch(
            events_data=pending_events,
            default_store=store,
            sync_source=StockLedgerEntry.SyncSource.MANUAL_FILE,
        )

        # 3. Fetch new ServerEvents (seq_id > last_applied_seq) matching store or store IS NULL
        new_events = get_server_events_for_store(
            store_identifier=store,
            after_seq=last_applied_seq,
            limit=500,
        )
        serialized_new_events = ServerEventSerializer(new_events, many=True).data
        latest_seq = new_events[-1].seq_id if new_events else last_applied_seq
        location_key = _location_key(store)

        return Response({
            "schema_version": "1.0",
            "file_type": "clothstock.server-event-export",
            "generated_at": timezone.now().isoformat(),
            "status": "success",
            "store_id": location_key,
            "store_code": store.code if store else "STORAGE",
            "batch_id": bundle_data.get("batch_id") or "",
            "acked_event_ids": result["acked_event_ids"],
            "processed_count": result["processed_count"],
            "skipped_count": result["skipped_count"],
            "skipped_events": result["skipped_events"],
            "errors": result["errors"],
            "after_seq": last_applied_seq,
            "last_applied_seq": last_applied_seq,
            "latest_seq": latest_seq,
            "next_after_seq": None,
            "has_more": False,
            "count": len(serialized_new_events),
            "events": serialized_new_events,
            "server_events": serialized_new_events,
            "server_events_count": len(new_events),
        }, status=status.HTTP_200_OK)


# ─────────────────────────────────────────────────────────────────────────────
# Sale & SaleItem ViewSets
# ─────────────────────────────────────────────────────────────────────────────

class BarcodeLookupView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from .barcode_lookup import lookup_barcode

        code = request.query_params.get('code') or request.query_params.get('barcode') or ''
        return Response(lookup_barcode(code))


class BarcodeQueueView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        rows = Variant.objects.select_related('product').prefetch_related('store_inventories').filter(
            barcode_source=Variant.BarcodeSource.GENERATED,
            barcode_status=Variant.BarcodeStatus.GENERATED,
        ).order_by('product__name', 'sku')
        return Response(VariantSerializer(rows, many=True).data)


class BarcodePrintConfirmView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from .barcode import mark_variants_printed

        ids = request.data.get('variant_ids') or []
        if isinstance(ids, str):
            ids = [ids]
        if not isinstance(ids, list) or not ids:
            raise ValidationError({'variant_ids': 'Select at least one generated barcode to confirm.'})
        changed = mark_variants_printed(ids, printed_at=request.data.get('printed_at'))
        return Response({
            'printed_count': len(changed),
            'variant_ids': [str(row.id) for row in changed],
        })


class QzCertificateView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from .qz_auth import read_certificate

        try:
            return Response({'certificate': read_certificate()})
        except FileNotFoundError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class QzSetupView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from django.http import HttpResponse

        from .qz_setup import content_type_for, detect_os, filename_for, html_installer, script_for

        kind = (request.query_params.get('format') or request.query_params.get('os') or 'html').lower()
        try:
            if kind in ('html', 'page', ''):
                response = HttpResponse(html_installer(), content_type=content_type_for('html'))
                response['Cache-Control'] = 'no-store'
                return response
            os_name = kind if kind in {'linux', 'windows', 'macos'} else detect_os(request.META.get('HTTP_USER_AGENT', ''))
            body = script_for(os_name)
            response = HttpResponse(body, content_type=content_type_for(os_name))
            response['Content-Disposition'] = f'attachment; filename="{filename_for(os_name)}"'
            response['Cache-Control'] = 'no-store'
            return response
        except FileNotFoundError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class QzSignView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from .qz_auth import sign_request

        message = request.data.get('request') or request.data.get('toSign') or ''
        if not str(message).strip():
            raise ValidationError({'request': 'QZ Tray signing payload is required.'})
        try:
            return Response({'signature': sign_request(str(message))})
        except FileNotFoundError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except RuntimeError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class OrganizationSettingsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(OrganizationSettingsSerializer(OrganizationSettings.load()).data)

    def patch(self, request):
        if not IsAdminOrOwner().has_permission(request, self):
            raise PermissionDenied('Only an owner can change the tax rate.')
        serializer = OrganizationSettingsSerializer(
            OrganizationSettings.load(),
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class DiscountViewSet(viewsets.ModelViewSet):
    queryset = Discount.objects.select_related('created_by', 'store').prefetch_related('variants').all()
    serializer_class = DiscountSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['is_active', 'source', 'discount_type', 'store']
    search_fields = ['name', 'customer_name', 'customer_phone']
    ordering_fields = ['created_at', 'name']

    def perform_update(self, serializer):
        instance = self.get_object()
        is_owner = IsAdminOrOwner().has_permission(self.request, self)
        if not is_owner:
            if instance.source == Discount.Source.ADMIN or instance.created_by_id != self.request.user.id:
                raise PermissionDenied('Only an owner can edit admin or another worker discounts.')
        serializer.save()

    def perform_destroy(self, instance):
        if not IsAdminOrOwner().has_permission(self.request, self):
            raise PermissionDenied('Only an owner can delete discounts. Deactivate instead.')
        instance.delete()


class CreditPaymentViewSet(viewsets.ModelViewSet):
    queryset = CreditPayment.objects.select_related('sale', 'received_by').all()
    serializer_class = CreditPaymentSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['sale', 'customer_phone']
    http_method_names = ['get', 'post', 'head', 'options']

    def perform_create(self, serializer):
        user = self.request.user
        with transaction.atomic():
            payment = serializer.save(
                received_by=user if user.is_authenticated else None,
                cashier_name=serializer.validated_data.get('cashier_name') or user.username,
                customer_phone=serializer.validated_data.get('customer_phone')
                or serializer.validated_data['sale'].customer_phone,
            )
            try:
                sale = apply_credit_payment(payment)
            except ValueError as exc:
                raise ValidationError({'amount': str(exc)})
            log_server_event(
                'CREDIT_PAYMENT_CREATED',
                store=sale.store,
                payload={
                    'id': str(payment.id),
                    'sale_id': str(payment.sale_id),
                    'customer_phone': payment.customer_phone,
                    'amount': str(payment.amount),
                    'amount_paid': str(sale.amount_paid),
                    'amount_on_credit': str(sale.amount_on_credit),
                    'cashier_name': payment.cashier_name,
                    'notes': payment.notes,
                    'received_at': payment.received_at.isoformat() if payment.received_at else timezone.now().isoformat(),
                },
            )


class CustomerAccountViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['phone', 'name']
    ordering_fields = ['balance', 'updated_at', 'name', 'phone']
    ordering = ['-balance', '-updated_at']

    def get_queryset(self):
        credit_sales = Sale.objects.filter(
            status=Sale.Status.COMPLETED,
            customer_phone=OuterRef('phone'),
            credit_original_amount__gt=0,
        )
        open_credit_sales = credit_sales.filter(amount_on_credit__gt=0)

        issued_subquery = (
            credit_sales.values('customer_phone')
            .annotate(total=Sum('credit_original_amount'))
            .values('total')[:1]
        )
        count_subquery = (
            credit_sales.values('customer_phone')
            .annotate(cnt=Count('id'))
            .values('cnt')[:1]
        )
        open_count_subquery = (
            open_credit_sales.values('customer_phone')
            .annotate(cnt=Count('id'))
            .values('cnt')[:1]
        )
        last_credit_subquery = (
            credit_sales.values('customer_phone')
            .annotate(latest=Max('sold_at'))
            .values('latest')[:1]
        )

        qs = CustomerAccount.objects.annotate(
            ann_total_credit_issued=Coalesce(
                Subquery(issued_subquery, output_field=DecimalField(max_digits=14, decimal_places=2)),
                Value(0, output_field=DecimalField(max_digits=14, decimal_places=2)),
            ),
            ann_credit_sales_count=Coalesce(
                Subquery(count_subquery, output_field=IntegerField()),
                Value(0, output_field=IntegerField()),
            ),
            ann_open_credit_sales_count=Coalesce(
                Subquery(open_count_subquery, output_field=IntegerField()),
                Value(0, output_field=IntegerField()),
            ),
            ann_last_credit_at=Subquery(last_credit_subquery),
        )

        status_filter = (self.request.query_params.get('status') or '').strip().lower()
        if status_filter == 'outstanding':
            qs = qs.filter(balance__gt=0)
        elif status_filter == 'settled':
            qs = qs.filter(balance__lte=0)
        elif status_filter == 'partial':
            qs = qs.filter(balance__gt=0, balance__lt=F('ann_total_credit_issued'))
        elif status_filter == 'unpaid':
            qs = qs.filter(balance__gt=0, balance__gte=F('ann_total_credit_issued'))
        return qs

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return CustomerAccountDetailSerializer
        return CustomerAccountSerializer


class SaleViewSet(viewsets.ModelViewSet):
    """
    /api/sales/

    List / retrieve / create / update / destroy Sales.

    Filtering:
      ?store=<id>          — filter by store
      ?status=COMPLETED    — filter by status (COMPLETED | VOIDED | RETURNED)
      ?payment_method=CASH — filter by payment method
      ?sold_at_after=<iso> — sales on or after this datetime
      ?sold_at_before=<iso>— sales on or before this datetime

    Search:
      ?search=<term>       — matches receipt_number, cashier_name, customer_name, store code/name

    Ordering:
      ?ordering=-sold_at   — default; also supports total_amount, created_at

    Uses SaleWriteSerializer for create/update (nested items accepted),
    and SaleSerializer for all read operations.
    """
    permission_classes = [permissions.IsAuthenticated]
    filter_backends    = [StoreScopeFilterBackend, DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields   = ['store', 'status', 'payment_method', 'sync_event', 'discount']
    search_fields      = ['receipt_number', 'cashier_name', 'customer_name', 'customer_phone',
                          'store__name', 'store__code']
    ordering_fields    = ['sold_at', 'total_amount', 'created_at']
    ordering           = ['-sold_at']

    def get_queryset(self):
        qs = Sale.objects.select_related(
            'store', 'sync_event', 'discount', 'cashier'
        ).prefetch_related(
            'items', 'items__variant', 'items__variant__product', 'credit_payments', 'credit_payments__received_by'
        ).all()

        sold_after  = self.request.query_params.get('sold_at_after')
        sold_before = self.request.query_params.get('sold_at_before')
        has_credit  = (self.request.query_params.get('has_credit') or '').lower()
        is_discounted = (self.request.query_params.get('is_discounted') or '').lower()
        if sold_after:
            qs = qs.filter(sold_at__gte=sold_after)
        if sold_before:
            qs = qs.filter(sold_at__lte=sold_before)
        if has_credit in ('1', 'true', 'yes'):
            qs = qs.filter(amount_on_credit__gt=0)
        elif has_credit == 'issued':
            qs = qs.filter(credit_original_amount__gt=0)
        if is_discounted in ('1', 'true', 'yes'):
            qs = qs.filter(Q(discount_amount__gt=0) | Q(discount__isnull=False))
        return qs

    def get_serializer_class(self):
        if self.action in ('create', 'update', 'partial_update'):
            return SaleWriteSerializer
        return SaleSerializer


class SaleItemViewSet(viewsets.ModelViewSet):
    """
    /api/sale-items/

    Manage individual line items within a Sale.
    Typically used to inspect or correct individual lines; bulk creation
    goes through POST /api/sales/ with nested items.

    Filtering:
      ?sale=<uuid>     — all items for a given Sale
      ?variant=<uuid>  — all sales of a given Variant
    """
    queryset = SaleItem.objects.select_related(
        'sale', 'sale__store',
        'variant', 'variant__product',
        'ledger_entry',
    ).all()
    serializer_class   = SaleItemSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends    = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields   = ['sale', 'variant']
    search_fields      = ['variant__sku', 'variant__barcode', 'variant__product__name',
                          'sale__receipt_number']
    ordering_fields    = ['id', 'quantity', 'unit_price', 'line_total']


# ─────────────────────────────────────────────────────────────────────────────
# Dedicated Analytics KPI Summary Endpoint
# ─────────────────────────────────────────────────────────────────────────────

class AnalyticsSummaryView(APIView):
    """
    GET /api/analytics/summary/
    Returns store-scoped live business KPI analytics computed directly
    from immutable StockLedgerEntry audit records:
      - Total Revenue & Units Sold (from reason=SALE with snapshotted unit_price)
      - Returns & Refund Impact (from reason=RETURN)
      - Net Sales, COGS, Gross Profit, and Margin %
      - Inbound Restocks vs Outbound Shrinkage (reason=STOCK_ADJUSTMENT)
      - Stocktake Audits & Reconciliation Variance (reason=STOCKTAKE_RECONCILIATION)
      - Warehouse Transfers (reason=WAREHOUSE_TRANSFER)
      - Action Distribution Breakdown (all action counts, volume, % share)
      - Top Performing Styles & Variants (from SALE ledger entries)
      - Daily Action Activity Timeline
      - Inventory Valuation & Current Stock Health
      - Multi-Store Comparison & Edge Sync Telemetry
    """
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

    def get(self, request, *args, **kwargs):
        resolved_store = resolve_store_from_request(request)

        # 1. Base querysets scoped to the store
        inventory_qs = StoreInventory.objects.filter(
            variant__is_active=True,
            variant__product__is_active=True,
        ).filter(
            Q(variant__product__category__isnull=True) |
            Q(variant__product__category__is_active=True)
        )
        ledger_qs = StockLedgerEntry.objects.select_related('store', 'variant', 'variant__product').all()

        if resolved_store == 'storage':
            inventory_qs = inventory_qs.filter(store__isnull=True)
            ledger_qs = ledger_qs.filter(store__isnull=True)
            scope_name = "Central Warehouse (Storage)"
            scope_code = "STORAGE"
            is_storage = True
        elif isinstance(resolved_store, Store):
            inventory_qs = inventory_qs.filter(store=resolved_store)
            ledger_qs = ledger_qs.filter(store=resolved_store)
            scope_name = resolved_store.name
            scope_code = resolved_store.code
            is_storage = False
        else:
            scope_name = "All Store Nodes"
            scope_code = "ALL"
            is_storage = False

        # 2. Date Range Filtering
        range_param = (
            request.query_params.get('range') or
            request.query_params.get('date_range') or
            '7d'
        ).lower()

        now = timezone.now()
        start_time = None
        if range_param == '7d':
            start_time = now - timedelta(days=7)
        elif range_param in ('30d', 'month'):
            start_time = now - timedelta(days=30)
        elif range_param == 'yesterday':
            start_time = now - timedelta(days=1)
        elif range_param == 'mtd':
            start_time = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        elif range_param == 'all':
            start_time = None

        if start_time:
            filtered_ledger = ledger_qs.filter(timestamp__gte=start_time)
        else:
            filtered_ledger = ledger_qs

        sales_qs = Sale.objects.filter(status=Sale.Status.COMPLETED)
        if resolved_store == 'storage':
            sales_qs = sales_qs.filter(store__isnull=True)
        elif isinstance(resolved_store, Store):
            sales_qs = sales_qs.filter(store=resolved_store)
        if start_time:
            sales_qs = sales_qs.filter(sold_at__gte=start_time)
        sale_money = sales_qs.aggregate(
            subtotal=Sum('subtotal'),
            discount_total=Sum('discount_amount'),
            tax_collected=Sum('tax_amount'),
            credit_issued=Sum('credit_original_amount'),
            credit_outstanding=Sum('amount_on_credit'),
            collected=Sum('amount_paid'),
            ticket_total=Sum('total_amount'),
        )
        sales_subtotal = float(sale_money['subtotal'] or 0)
        total_discounts = float(sale_money['discount_total'] or 0)
        tax_collected = float(sale_money['tax_collected'] or 0)
        credit_issued = float(sale_money['credit_issued'] or 0)
        credit_outstanding = float(sale_money['credit_outstanding'] or 0)
        cash_collected = float(sale_money['collected'] or 0)
        ticket_total = float(sale_money['ticket_total'] or 0)
        net_sales_ex_tax = max(0.0, sales_subtotal - total_discounts)
        credit_repaid = max(0.0, credit_issued - credit_outstanding)
        credit_sales_count = sales_qs.filter(credit_original_amount__gt=0).count()
        credit_outstanding_count = sales_qs.filter(amount_on_credit__gt=0).count()
        discounted_sales_count = sales_qs.filter(Q(discount_amount__gt=0) | Q(discount__isnull=False)).count()

        top_discounts_rows = (
            sales_qs.filter(Q(discount_amount__gt=0) | Q(discount__isnull=False))
            .values('discount_id', 'discount_name', 'discount_type', 'discount__source', 'discount__created_by__username')
            .annotate(
                uses=Count('id'),
                discount_total=Sum('discount_amount'),
                sales_total=Sum('total_amount'),
            )
            .order_by('-discount_total', '-uses')[:6]
        )
        top_discounts = [
            {
                'discount_id': str(row['discount_id']) if row['discount_id'] else None,
                'name': row['discount_name'] or 'Manual discount',
                'discount_type': row['discount_type'] or '',
                'source': row['discount__source'] or 'POS_ADHOC',
                'created_by': row['discount__created_by__username'] or '',
                'uses': int(row['uses'] or 0),
                'discount_total': round(float(row['discount_total'] or 0), 2),
                'sales_total': round(float(row['sales_total'] or 0), 2),
            }
            for row in top_discounts_rows
        ]

        credit_variant_rows = (
            SaleItem.objects.filter(sale__in=sales_qs.filter(credit_original_amount__gt=0))
            .values('variant_id', 'variant__sku', 'variant__product__name')
            .annotate(
                units=Sum('quantity'),
                line_total=Sum('line_total'),
                sales_count=Count('sale_id', distinct=True),
            )
            .order_by('-line_total', '-units')[:6]
        )
        credit_by_variant = [
            {
                'variant_id': str(row['variant_id']),
                'sku': row['variant__sku'] or 'SKU',
                'product_name': row['variant__product__name'] or 'Product',
                'units': int(row['units'] or 0),
                'line_total': round(float(row['line_total'] or 0), 2),
                'sales_count': int(row['sales_count'] or 0),
            }
            for row in credit_variant_rows
        ]

        # 3. Comprehensive Analytics from StockLedgerEntry
        # Fetch entries into memory for fast multi-angle aggregations
        entries = list(filtered_ledger[:2500])

        units_sold = 0
        gross_revenue = 0.0
        cogs = 0.0
        sales_count = 0

        units_returned = 0
        refunds_value = 0.0
        returns_count = 0

        units_restocked = 0
        restocks_count = 0

        units_deducted = 0
        deductions_count = 0

        stocktake_variances = 0
        stocktake_count = 0

        transfers_units = 0
        transfers_count = 0

        # Variant sales accumulator: {variant_id: {'sku': ..., 'product_name': ..., 'units': ..., 'rev': ...}}
        variant_sales_map = {}

        # Daily timeline accumulator: {YYYY-MM-DD: {'sales': 0, 'returns': 0, 'adjustments': 0, 'transfers': 0, 'revenue': 0.0}}
        timeline_map = {}
        for d in range(7):
            day_key = (now - timedelta(days=6 - d)).strftime('%Y-%m-%d')
            timeline_map[day_key] = {'sales': 0, 'returns': 0, 'adjustments': 0, 'transfers': 0, 'revenue': 0.0}

        for e in entries:
            r = e.reason
            d = e.delta
            day_str = e.timestamp.strftime('%Y-%m-%d') if e.timestamp else None

            # Price & Cost with fallbacks
            price = float(e.unit_price or (e.variant.price if e.variant else 0.0))
            cost = float(e.unit_cost or (e.variant.cost if e.variant else 0.0))

            if r == StockLedgerEntry.Reason.SALE:
                qty = abs(d)
                units_sold += qty
                sale_rev = qty * price
                gross_revenue += sale_rev
                cogs += qty * cost
                sales_count += 1

                if day_str in timeline_map:
                    timeline_map[day_str]['sales'] += qty
                    timeline_map[day_str]['revenue'] += sale_rev

                if e.variant_id:
                    v_key = str(e.variant_id)
                    if v_key not in variant_sales_map:
                        variant_sales_map[v_key] = {
                            'id': v_key,
                            'sku': e.variant.sku if e.variant else (e.variant_sku or 'SKU'),
                            'product_name': e.variant.product.name if e.variant and e.variant.product else (e.product_name or 'Product'),
                            'units_sold': 0,
                            'revenue': 0.0,
                        }
                    variant_sales_map[v_key]['units_sold'] += qty
                    variant_sales_map[v_key]['revenue'] += sale_rev

            elif r == StockLedgerEntry.Reason.RETURN:
                qty = abs(d)
                units_returned += qty
                refunds_value += qty * price
                returns_count += 1
                if day_str in timeline_map:
                    timeline_map[day_str]['returns'] += qty

            elif r == StockLedgerEntry.Reason.STOCK_ADJUSTMENT:
                if d > 0:
                    units_restocked += d
                    restocks_count += 1
                else:
                    units_deducted += abs(d)
                    deductions_count += 1
                if day_str in timeline_map:
                    timeline_map[day_str]['adjustments'] += abs(d)

            elif r == StockLedgerEntry.Reason.STOCKTAKE_RECONCILIATION:
                stocktake_variances += abs(d)
                stocktake_count += 1
                if day_str in timeline_map:
                    timeline_map[day_str]['adjustments'] += abs(d)

            elif r == StockLedgerEntry.Reason.WAREHOUSE_TRANSFER:
                transfers_units += abs(d)
                transfers_count += 1
                if day_str in timeline_map:
                    timeline_map[day_str]['transfers'] += abs(d)

        # Net financials
        net_revenue = max(0.0, gross_revenue - refunds_value)
        net_units_sold = max(0, units_sold - units_returned)
        gross_profit = net_revenue - cogs
        profit_margin_pct = round((gross_profit / net_revenue * 100), 1) if net_revenue > 0 else 0.0
        avg_sale_price = round(gross_revenue / units_sold, 2) if units_sold > 0 else 0.0

        # Action Distribution breakdown
        total_actions = len(entries)
        actions_summary = [
            {
                "reason": "SALE",
                "label": "Customer Sales",
                "count": sales_count,
                "units_impact": -units_sold,
                "monetary_impact": round(gross_revenue, 2),
                "icon": "shopping_cart",
                "badge_class": "bg-error-container text-on-error-container",
            },
            {
                "reason": "RETURN",
                "label": "Returns & Refunds",
                "count": returns_count,
                "units_impact": units_returned,
                "monetary_impact": -round(refunds_value, 2),
                "icon": "assignment_return",
                "badge_class": "bg-amber-100 text-amber-800",
            },
            {
                "reason": "RESTOCK",
                "label": "Stock Inbound & Additions",
                "count": restocks_count,
                "units_impact": units_restocked,
                "monetary_impact": None,
                "icon": "add_circle",
                "badge_class": "bg-[#ecfdf5] text-[#047857]",
            },
            {
                "reason": "SHRINKAGE",
                "label": "Damage & Shrinkage Deductions",
                "count": deductions_count,
                "units_impact": -units_deducted,
                "monetary_impact": None,
                "icon": "remove_circle",
                "badge_class": "bg-error-container text-on-error-container",
            },
            {
                "reason": "STOCKTAKE",
                "label": "Stocktake Audit Reconciliations",
                "count": stocktake_count,
                "units_impact": stocktake_variances,
                "monetary_impact": None,
                "icon": "fact_check",
                "badge_class": "bg-secondary-fixed text-on-secondary-fixed",
            },
            {
                "reason": "TRANSFER",
                "label": "Location Transfers",
                "count": transfers_count // 2 if transfers_count > 1 else transfers_count,
                "units_impact": transfers_units // 2 if transfers_units > 1 else transfers_units,
                "monetary_impact": None,
                "icon": "local_shipping",
                "badge_class": "bg-primary-fixed text-on-primary-fixed",
            },
        ]

        # Top 5 performing styles from ledger
        top_products = sorted(
            variant_sales_map.values(),
            key=lambda x: (x['revenue'], x['units_sold']),
            reverse=True
        )[:5]

        # Action Activity timeline array
        timeline = []
        for day_str, data in sorted(timeline_map.items()):
            dt = timezone.datetime.strptime(day_str, '%Y-%m-%d')
            timeline.append({
                "date": dt.strftime('%b %d'),
                "full_date": day_str,
                "sales": data['sales'],
                "returns": data['returns'],
                "adjustments": data['adjustments'],
                "transfers": data['transfers'],
                "revenue": round(data.get('revenue', 0.0), 2),
                "net_units": data['sales'] - data['returns'] + data['adjustments'],
            })

        # 4. Inventory Valuation & Counts from StoreInventory
        inv_units_agg = inventory_qs.aggregate(total_stock=Sum('quantity_on_hand'))
        total_stock_units = int(inv_units_agg['total_stock'] or 0)

        valuation = 0.0
        for item in inventory_qs.select_related('variant').filter(quantity_on_hand__gt=0)[:2000]:
            valuation += float(item.quantity_on_hand * (item.variant.price if item.variant else 0))

        active_styles_count = Product.objects.filter(
            is_active=True,
            variants__is_active=True,
            variants__store_inventories__in=inventory_qs,
            variants__store_inventories__quantity_on_hand__gt=0
        ).filter(
            Q(category__isnull=True) | Q(category__is_active=True)
        ).distinct().count()

        negative_skus_count = inventory_qs.filter(quantity_on_hand__lt=0).count()

        # 5. Multi-Store Comparison from StockLedgerEntry
        store_breakdown = []
        all_stores = Store.objects.filter(is_active=True)
        for st in all_stores:
            st_sales_entries = StockLedgerEntry.objects.filter(store=st, reason=StockLedgerEntry.Reason.SALE)
            st_rev = 0.0
            st_sold = 0
            for row in st_sales_entries[:500]:
                q = abs(row.delta)
                st_sold += q
                p = float(row.unit_price or (row.variant.price if row.variant else 0.0))
                st_rev += q * p

            st_stock = int(StoreInventory.objects.filter(store=st).aggregate(u=Sum('quantity_on_hand'))['u'] or 0)
            st_total_throughput = st_sold + max(0, st_stock)
            st_pct = round((st_sold / st_total_throughput) * 100, 1) if st_total_throughput > 0 else 0.0

            store_breakdown.append({
                "id": st.id,
                "name": st.name,
                "code": st.code,
                "is_storage": False,
                "revenue": round(st_rev, 2),
                "units_sold": st_sold,
                "stock_units": st_stock,
                "sell_through_pct": st_pct,
            })

        storage_sales = StockLedgerEntry.objects.filter(store__isnull=True, reason=StockLedgerEntry.Reason.SALE)
        storage_rev = 0.0
        storage_sold = 0
        for row in storage_sales[:500]:
            q = abs(row.delta)
            storage_sold += q
            p = float(row.unit_price or (row.variant.price if row.variant else 0.0))
            storage_rev += q * p
        storage_stock = int(
            StoreInventory.objects.filter(store__isnull=True).aggregate(u=Sum('quantity_on_hand'))['u'] or 0
        )
        storage_throughput = storage_sold + max(0, storage_stock)
        store_breakdown.insert(0, {
            "id": None,
            "name": "Central storage",
            "code": "STORAGE",
            "is_storage": True,
            "revenue": round(storage_rev, 2),
            "units_sold": storage_sold,
            "stock_units": storage_stock,
            "sell_through_pct": round((storage_sold / storage_throughput) * 100, 1) if storage_throughput > 0 else 0.0,
        })

        # 6. Edge Node Telemetry
        edge_telemetry = []
        for st in all_stores:
            last_sync = SyncEvent.objects.filter(store=st).order_by('-created_at').first()
            pending_count = SyncEvent.objects.filter(store=st, status=SyncEvent.Status.PENDING).count()
            edge_telemetry.append({
                "store_id": st.id,
                "store_name": st.name,
                "store_code": st.code,
                "is_storage": False,
                "status": "ONLINE" if st.is_active else "OFFLINE",
                "pending_events": pending_count,
                "last_synced_at": last_sync.processed_at.isoformat() if last_sync and last_sync.processed_at else None,
            })

        return Response({
            "status": "success",
            "scope": {
                "id": resolved_store.id if isinstance(resolved_store, Store) else (resolved_store or "all"),
                "name": scope_name,
                "code": scope_code,
                "is_storage": is_storage,
            },
            "range": range_param,
            "kpis": {
                # Revenue & Net Sales
                "total_revenue": round(net_revenue, 2),
                "gross_revenue": round(gross_revenue, 2),
                "units_sold": units_sold,
                "units_returned": units_returned,
                "net_units_sold": net_units_sold,
                "refunds_value": round(refunds_value, 2),
                "avg_price": avg_sale_price,
                # Profitability from snapshotted unit_cost
                "cogs": round(cogs, 2),
                "gross_profit": round(gross_profit, 2),
                "profit_margin_pct": profit_margin_pct,
                # Actions & Operations
                "total_ledger_actions": total_actions,
                "units_restocked": units_restocked,
                "units_deducted": units_deducted,
                "stocktake_variances": stocktake_variances,
                "transfers_units": transfers_units // 2 if transfers_units > 1 else transfers_units,
                # Inventory Health
                "valuation": round(valuation, 2),
                "total_stock_units": total_stock_units,
                "active_styles_count": active_styles_count,
                "negative_skus_count": negative_skus_count,
                "sales_subtotal": round(sales_subtotal, 2),
                "net_sales_ex_tax": round(net_sales_ex_tax, 2),
                "total_discounts": round(total_discounts, 2),
                "discounted_sales_count": discounted_sales_count,
                "tax_collected": round(tax_collected, 2),
                "credit_issued": round(credit_issued, 2),
                "credit_outstanding": round(credit_outstanding, 2),
                "credit_repaid": round(credit_repaid, 2),
                "credit_sales_count": credit_sales_count,
                "credit_outstanding_count": credit_outstanding_count,
                "cash_collected": round(cash_collected, 2),
                "ticket_total": round(ticket_total, 2),
            },
            "actions_summary": actions_summary,
            "top_products": top_products,
            "top_discounts": top_discounts,
            "credit_by_variant": credit_by_variant,
            "timeline": timeline,
            "store_breakdown": store_breakdown,
            "edge_telemetry": edge_telemetry,
        }, status=status.HTTP_200_OK)
