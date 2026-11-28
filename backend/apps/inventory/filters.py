import logging
from django.db import models
from rest_framework import filters
from rest_framework.exceptions import NotFound
from .models import Store
from .sync_service import is_storage_identifier

logger = logging.getLogger(__name__)


def resolve_store_from_request(request):
    """
    Extract and validate the active store from the request.
    Returns:
      - None: when absent, empty, or 'all' (all retail stores + storage)
      - 'storage': central warehouse (StoreInventory.store is NULL)
      - Store instance: a retail store
    """
    _qp = getattr(request, 'query_params', None) or request.GET
    store_val = (
        request.headers.get('X-Store-ID') or
        request.META.get('HTTP_X_STORE_ID') or
        _qp.get('store_id') or
        _qp.get('store')
    )

    if not store_val:
        return None

    cleaned = str(store_val).strip().lower()
    if cleaned in ('all', '', 'false'):
        return None

    if is_storage_identifier(store_val):
        return 'storage'

    if str(store_val).isdigit():
        store = Store.objects.filter(pk=int(store_val)).first()
    else:
        store = Store.objects.filter(code__iexact=str(store_val).strip()).first()

    if not store:
        raise NotFound(detail=f"Store location '{store_val}' was not found in the system.")

    return store


class StoreScopeFilterBackend(filters.BaseFilterBackend):
    """
    Scope querysets by X-Store-ID / ?store_id= / ?store=.
    Central warehouse is always store__isnull=True (not is_warehouse).
    """

    def filter_queryset(self, request, queryset, view):
        resolved = resolve_store_from_request(request)
        model = queryset.model
        storage_q = models.Q(store__isnull=True)

        if resolved == 'storage':
            if hasattr(model, 'store'):
                return queryset.filter(storage_q)
            if hasattr(model, 'variants'):
                return queryset.filter(
                    variants__store_inventories__store__isnull=True,
                    variants__store_inventories__quantity_on_hand__gt=0,
                ).distinct()
            if hasattr(model, 'store_inventories'):
                return queryset.filter(
                    store_inventories__store__isnull=True,
                    store_inventories__quantity_on_hand__gt=0,
                ).distinct()
            return queryset

        if isinstance(resolved, Store):
            if hasattr(model, 'store'):
                return queryset.filter(store=resolved)
            if hasattr(model, 'variants'):
                return queryset.filter(
                    variants__store_inventories__store=resolved,
                    variants__store_inventories__quantity_on_hand__gt=0,
                ).distinct()
            if hasattr(model, 'store_inventories'):
                return queryset.filter(
                    store_inventories__store=resolved,
                    store_inventories__quantity_on_hand__gt=0,
                ).distinct()
            if hasattr(model, 'sale'):
                return queryset.filter(sale__store=resolved)
            return queryset

        if getattr(view, 'exclude_storage_by_default', False) and hasattr(model, 'store'):
            return queryset.filter(store__isnull=False)

        return queryset
