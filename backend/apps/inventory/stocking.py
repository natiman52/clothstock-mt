from django.db import transaction

from .models import StockLedgerEntry, StoreInventory, Variant
from .signals import log_server_event


def option_key(size, color):
    return (
        str(size or '').strip().casefold(),
        str(color or '').strip().casefold(),
    )


def similar_variant_exists(product, size, color, exclude_pk=None):
    key = option_key(size, color)
    if not key[0] or not key[1] or product is None:
        return False
    qs = Variant.objects.filter(product=product).only('id', 'size', 'color')
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    return any(option_key(row.size, row.color) == key for row in qs)


def seed_central_storage_stock(variant, quantity, notes=''):
    """
    Place first stock for a new SKU in Central Storage (store=null).
    Emits LEDGER_STOCK_ADJUSTMENT (same path as admin adjust) so POS receives
    one inventory event, not a duplicate INVENTORY_DELTA.
    """
    qty = int(quantity)
    if qty < 1:
        raise ValueError('Initial quantity must be at least 1.')

    with transaction.atomic():
        inventory, _created = StoreInventory.objects.select_for_update().get_or_create(
            store=None,
            variant=variant,
            defaults={'quantity_on_hand': 0},
        )
        previous = inventory.quantity_on_hand
        inventory.quantity_on_hand = previous + qty
        inventory._skip_server_event = True
        inventory.save(update_fields=['quantity_on_hand', 'updated_at'])

        ledger = StockLedgerEntry.objects.create(
            store=None,
            variant=variant,
            delta=qty,
            resulting_balance=inventory.quantity_on_hand,
            unit_price=variant.price,
            unit_cost=variant.cost,
            reason=StockLedgerEntry.Reason.STOCK_ADJUSTMENT,
            sync_source=StockLedgerEntry.SyncSource.WEB_ADMIN,
            notes=notes or 'Initial central storage stock',
        )
        event = log_server_event(
            'LEDGER_STOCK_ADJUSTMENT',
            store=None,
            payload={
                'store_id': None,
                'store_code': 'STORAGE',
                'variant_id': str(variant.id),
                'variant_sku': variant.sku,
                'previous_balance': previous,
                'delta': qty,
                'resulting_balance': inventory.quantity_on_hand,
                'reason': StockLedgerEntry.Reason.STOCK_ADJUSTMENT,
                'ledger_id': ledger.id,
            },
        )
        ledger.server_event = event
        ledger.save(update_fields=['server_event'])
        return inventory
