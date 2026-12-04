import uuid
import logging
from decimal import Decimal
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from django.contrib.auth import get_user_model

from .models import (
    Store,
    Variant,
    StoreInventory,
    SyncEvent,
    ServerEvent,
    StockLedgerEntry,
    Sale,
    SaleItem,
    Discount,
    CreditPayment,
    OrganizationSettings,
)
from .commerce import apply_credit_payment, apply_sale_credit, deactivate_one_shot
from .pricing import money
from .signals import suppress_server_events, log_server_event

logger = logging.getLogger(__name__)

STORAGE_TOKENS = frozenset({
    '', 'storage', 'warehouse', 'central', 'unassigned', 'null', 'none', 'false',
})


def is_storage_identifier(store_identifier):
    """Central warehouse is represented by a null store, not is_warehouse=True."""
    if store_identifier is None:
        return True
    if isinstance(store_identifier, Store):
        return False
    return str(store_identifier).strip().lower() in STORAGE_TOKENS


def resolve_store(store_identifier):
    """
    Resolve a retail Store by integer ID or unique code.
    Storage/warehouse tokens and empty values return None (central warehouse).
    """
    if is_storage_identifier(store_identifier):
        return None
    if isinstance(store_identifier, Store):
        return store_identifier

    if str(store_identifier).isdigit():
        store = Store.objects.filter(pk=int(store_identifier)).first()
        if store:
            return store

    return Store.objects.filter(code__iexact=str(store_identifier)).first()


def resolve_sync_location(store_identifier, default_store=None):
    """
    Returns (store, found).
    store is None when the location is central warehouse.
    found is False when a non-storage identifier does not match a Store.
    """
    if store_identifier is None or store_identifier == '':
        if default_store is None or is_storage_identifier(default_store):
            return None, True
        if isinstance(default_store, Store):
            return default_store, True
        store_identifier = default_store
    if is_storage_identifier(store_identifier):
        return None, True
    if isinstance(store_identifier, Store):
        return store_identifier, True
    store = resolve_store(store_identifier)
    if store is None:
        return None, False
    return store, True


def resolve_variant(item_dict):
    """
    Find a Variant by variant_id (UUID), sku, or barcode.
    """
    variant_id = item_dict.get('variant_id') or item_dict.get('variant')
    if variant_id:
        try:
            v = Variant.objects.filter(id=variant_id).first()
            if v:
                return v
        except (ValueError, TypeError):
            pass

    sku = item_dict.get('sku')
    if sku:
        v = Variant.objects.filter(sku__iexact=str(sku)).first()
        if v:
            return v

    barcode = item_dict.get('barcode')
    if barcode:
        v = Variant.objects.filter(barcode__iexact=str(barcode)).first()
        if v:
            return v

    return None


def map_reason(reason_str, event_type):
    """
    Map input string or event_type to StockLedgerEntry.Reason choice.
    """
    candidate = (reason_str or event_type or '').upper().strip()
    if 'RETURN' in candidate or 'REFUND' in candidate:
        return StockLedgerEntry.Reason.RETURN
    if 'SALE' in candidate or candidate == 'ORDER':
        return StockLedgerEntry.Reason.SALE
    if 'TRANSFER' in candidate or candidate == 'WAREHOUSE_TRANSFER':
        return StockLedgerEntry.Reason.WAREHOUSE_TRANSFER
    if 'STOCKTAKE' in candidate or 'RECONCIL' in candidate:
        return StockLedgerEntry.Reason.STOCKTAKE_RECONCILIATION
    if 'ADJUST' in candidate or 'CORRECTION' in candidate:
        return StockLedgerEntry.Reason.STOCK_ADJUSTMENT

    return StockLedgerEntry.Reason.STOCK_ADJUSTMENT


def process_single_sync_event(event_data, default_store, sync_source):
    """
    Process an individual SyncEvent idempotently.
    Returns: (event_id_str, was_skipped, skip_info, error_detail)
    """
    raw_event_id = event_data.get('event_id')
    NAMESPACE_SYNC = uuid.UUID('6ba7c100-9dbd-12d3-80b4-00c60fd430c8')
    if raw_event_id:
        try:
            event_id = uuid.UUID(str(raw_event_id))
        except (ValueError, AttributeError):
            event_id = uuid.uuid5(NAMESPACE_SYNC,str(raw_event_id))
    else:
        event_id = uuid.uuid4()

    event_id_str = str(event_id)

    # 1. Idempotency Check: skip already processed event_id
    existing_event = SyncEvent.objects.filter(event_id=event_id).first()
    if existing_event:
        skip_info = None
        if isinstance(existing_event.payload, dict) and '_sync_skip' in existing_event.payload:
            skip_info = existing_event.payload['_sync_skip']
        return event_id_str, True, skip_info, None

    # 2. Resolve location (None = central warehouse / store=null)
    store_identifier = event_data.get('store_id') or event_data.get('store')
    store, found = resolve_sync_location(store_identifier, default_store=default_store)
    if not found:
        return event_id_str, False, None, f"Unknown or missing store: '{store_identifier}'"

    event_type = event_data.get('event_type', 'SALE').upper()
    payload = event_data.get('payload', {})
    if not isinstance(payload, dict):
        payload = {'raw_payload': payload}

    if event_type == 'CREDIT_PAYMENT':
        return _process_credit_payment_event(event_id, event_id_str, store, payload, event_data)

    if event_type == 'BARCODE_PRINTED':
        return _process_barcode_printed_event(event_id, event_id_str, store, payload, event_data)

    # Extract event timestamp
    raw_timestamp = payload.get('timestamp') or event_data.get('created_at') or payload.get('created_at')
    if raw_timestamp:
        parsed_dt = parse_datetime(str(raw_timestamp))
        event_timestamp = parsed_dt if parsed_dt else timezone.now()
    else:
        event_timestamp = timezone.now()

    # 3. Extract items/deltas
    items = payload.get('items') or payload.get('lines')
    if not items or not isinstance(items, list):
        # Single item payload
        items = [payload]

    with transaction.atomic(), suppress_server_events():
        # Create SyncEvent record (marked with _skip_ledger_entry so signal does not duplicate
        # the fine-grained inventory-locked ledger entries created below)
        sync_event = SyncEvent(
            event_id=event_id,
            store=store,
            event_type=event_type,
            payload=payload,
            status=SyncEvent.Status.PROCESSED,
            processed_at=timezone.now(),
        )
        sync_event._skip_ledger_entry = True
        sync_event.save()

        ledger_entries_by_variant = {}
        for item in items:
            variant = resolve_variant(item)
            if not variant:
                logger.warning("SyncEvent %s: variant not found for item %s", event_id_str, item)
                continue

            # Determine delta
            if 'delta' in item:
                delta = int(item['delta'])
            elif 'quantity' in item:
                qty = int(item['quantity'])
                # Sale reduces stock
                if event_type in ('SALE', 'ORDER'):
                    delta = -abs(qty)
                elif event_type in ('RETURN', 'REFUND'):
                    delta = abs(qty)
                else:
                    delta = qty
            else:
                delta = 0

            reason = map_reason(item.get('reason'), event_type)

            # Update StoreInventory (select_for_update inside transaction to prevent race conditions)
            inventory, _ = StoreInventory.objects.select_for_update().get_or_create(
                store=store,
                variant=variant,
                defaults={'quantity_on_hand': 0}
            )

            inventory.quantity_on_hand += delta
            inventory.save(update_fields=['quantity_on_hand', 'updated_at'])
            resulting_balance = inventory.quantity_on_hand

            # Flag negative balance instead of blocking sales
            notes = item.get('notes', '')
            if resulting_balance < 0:
                flag = f"[FLAGGED: NEGATIVE STOCK BALANCE {resulting_balance}]"
                notes = f"{flag} {notes}".strip()

            # Snapshot price and cost at transaction time for exact historical analytics
            unit_price = item.get('unit_price') or item.get('price') or variant.price
            unit_cost = item.get('unit_cost') or item.get('cost') or variant.cost

            # Record immutable StockLedgerEntry
            ledger_entry = StockLedgerEntry.objects.create(
                store=store,
                variant=variant,
                delta=delta,
                resulting_balance=resulting_balance,
                unit_price=unit_price,
                unit_cost=unit_cost,
                reason=reason,
                sync_source=sync_source,
                timestamp=event_timestamp,
                sync_event=sync_event,
                notes=notes,
            )
            ledger_entries_by_variant.setdefault(variant.pk, []).append(ledger_entry)

            # Emit a device-aware inventory delta, rather than relying on the
            # StoreInventory post-save signal's absolute snapshot. This lets an
            # offline POS merge the server-side result without replaying stale
            # absolute quantities over its own pending checkout.
            log_server_event(
                'INVENTORY_DELTA',
                store=store,
                payload={
                    'store_id': store.pk if store else None,
                    'store_code': store.code if store else 'STORAGE',
                    'variant_id': str(variant.pk),
                    'variant_sku': variant.sku,
                    'delta': delta,
                    'resulting_balance': resulting_balance,
                    'origin_event_id': event_id_str,
                    'timestamp': event_timestamp.isoformat(),
                },
            )

        sale_record = payload.get('sale_record')
        if event_type in ('SALE', 'ORDER') and isinstance(sale_record, dict):
            raw_sale_id = sale_record.get('id') or payload.get('sale_id')
            try:
                sale_id = uuid.UUID(str(raw_sale_id))
            except (ValueError, TypeError, AttributeError):
                raise ValueError(f"Invalid sale ID in sync event: {raw_sale_id!r}")

            sale_timestamp = parse_datetime(
                str(sale_record.get('sold_at') or raw_timestamp or '')
            ) or event_timestamp
            discount = _resolve_synced_discount(sale_record, store)
            cashier_user = _resolve_user(
                sale_record.get('cashier_user_id') or sale_record.get('cashier_id'),
                username=sale_record.get('cashier_username') or sale_record.get('cashier_name'),
            )
            tax_rate = sale_record.get('tax_rate_percent')
            if tax_rate is None:
                tax_rate = OrganizationSettings.load().tax_rate_percent
            amount_paid = money(sale_record.get('amount_paid', sale_record.get('total_amount', 0)))
            amount_on_credit = money(sale_record.get('amount_on_credit', 0))
            sale = Sale.objects.create(
                id=sale_id,
                store=store,
                sync_event=sync_event,
                receipt_number=sale_record.get('receipt_number', ''),
                sold_at=sale_timestamp,
                payment_method=sale_record.get('payment_method', Sale.PaymentMethod.CASH),
                status=sale_record.get('status', Sale.Status.COMPLETED),
                subtotal=sale_record.get('subtotal', 0),
                discount=discount,
                discount_name=sale_record.get('discount_name') or (discount.name if discount else ''),
                discount_type=sale_record.get('discount_type') or (discount.discount_type if discount else ''),
                discount_value=sale_record.get('discount_value') or (discount.value if discount else 0),
                discount_amount=sale_record.get('discount_amount', 0),
                tax_rate_percent=tax_rate,
                tax_amount=sale_record.get('tax_amount', 0),
                total_amount=sale_record.get('total_amount', 0),
                amount_paid=amount_paid,
                amount_on_credit=amount_on_credit,
                credit_original_amount=amount_on_credit,
                cashier=cashier_user,
                cashier_name=sale_record.get('cashier_name', ''),
                customer_name=sale_record.get('customer_name', ''),
                customer_phone=sale_record.get('customer_phone', ''),
                notes=sale_record.get('notes', ''),
            )

            sale_items = sale_record.get('items', [])
            if not isinstance(sale_items, list) or not sale_items:
                raise ValueError("Sale sync record must include at least one item")

            scoped_variant_ids = (
                {str(pk) for pk in discount.variants.values_list('id', flat=True)}
                if discount is not None
                else set()
            )
            for sale_item in sale_items:
                if not isinstance(sale_item, dict):
                    raise ValueError(f"Invalid sale item in sync record: {sale_item!r}")
                variant = resolve_variant(sale_item)
                if not variant:
                    raise ValueError(
                        f"Sale variant not found for sync item: {sale_item!r}"
                    )

                quantity = abs(int(sale_item.get('quantity', 0)))
                if quantity == 0:
                    raise ValueError(f"Sale item quantity must be non-zero: {sale_item!r}")

                raw_unit_price = sale_item.get('unit_price')
                raw_unit_cost = sale_item.get('unit_cost')
                raw_discount = sale_item.get('discount_amount')
                unit_price = Decimal(str(
                    variant.price if raw_unit_price is None else raw_unit_price
                ))
                unit_cost = Decimal(str(
                    variant.cost if raw_unit_cost is None else raw_unit_cost
                ))
                discount_amount = Decimal(str(
                    0 if raw_discount is None else raw_discount
                ))
                raw_line_total = sale_item.get('line_total')
                line_total = Decimal(str(
                    (unit_price * quantity) - discount_amount
                    if raw_line_total is None
                    else raw_line_total
                ))
                variant_ledger_entries = ledger_entries_by_variant.get(variant.pk, [])
                ledger_entry = next(
                    (entry for entry in variant_ledger_entries if entry.delta == -quantity),
                    None,
                )
                if ledger_entry is None:
                    raise ValueError(
                        f"Sale item has no matching inventory event: {sale_item!r}"
                    )
                variant_ledger_entries.remove(ledger_entry)
                item_discount = None
                if discount is not None and (not scoped_variant_ids or str(variant.pk) in scoped_variant_ids):
                    item_discount = discount
                SaleItem.objects.create(
                    sale=sale,
                    variant=variant,
                    quantity=quantity,
                    unit_price=unit_price,
                    unit_cost=unit_cost,
                    discount=item_discount,
                    discount_amount=discount_amount,
                    line_total=line_total,
                    ledger_entry=ledger_entry,
                )

            apply_sale_credit(sale)
            deactivate_one_shot(discount)

    return event_id_str, False, None, None


def _resolve_user(user_id=None, username=None):
    User = get_user_model()
    if user_id:
        user = User.objects.filter(pk=user_id).first()
        if user:
            return user
    if username:
        return User.objects.filter(username__iexact=str(username).strip()).first()
    return None


def _resolve_synced_discount(sale_record, store):
    raw = sale_record.get('discount') if isinstance(sale_record.get('discount'), dict) else None
    discount_id = sale_record.get('discount_id') or (raw or {}).get('id')
    if not discount_id:
        return None
    try:
        discount_uuid = uuid.UUID(str(discount_id))
    except (ValueError, TypeError, AttributeError):
        return None
    existing = Discount.objects.filter(pk=discount_uuid).first()
    if existing:
        return existing
    payload = raw or sale_record
    created_by = _resolve_user(
        payload.get('created_by_id') or sale_record.get('cashier_user_id'),
        username=payload.get('created_by_username') or payload.get('created_by_name') or sale_record.get('cashier_username') or sale_record.get('cashier_name'),
    )
    discount = Discount(
        id=discount_uuid,
        name=payload.get('name') or sale_record.get('discount_name') or 'POS discount',
        discount_type=payload.get('discount_type') or sale_record.get('discount_type') or Discount.Type.AMOUNT,
        value=payload.get('value') or sale_record.get('discount_value') or sale_record.get('discount_amount') or 0,
        is_active=False if payload.get('one_shot', True) else bool(payload.get('is_active', True)),
        source=payload.get('source') or Discount.Source.POS_ADHOC,
        one_shot=bool(payload.get('one_shot', True)),
        store=store,
        created_by=created_by,
        customer_name=payload.get('customer_name') or sale_record.get('customer_name') or '',
        customer_phone=payload.get('customer_phone') or sale_record.get('customer_phone') or '',
    )
    discount._skip_server_event = True
    discount.save()
    variant_ids = payload.get('variant_ids') or []
    if variant_ids:
        discount.variants.set(list(Variant.objects.filter(pk__in=variant_ids)))
    return discount


def _process_credit_payment_event(event_id, event_id_str, store, payload, event_data):
    with transaction.atomic(), suppress_server_events():
        sale_id = payload.get('sale_id') or event_data.get('sale_id')
        sale = Sale.objects.select_for_update().filter(pk=sale_id).first()
        if not sale:
            raise ValueError(f'Credit payment references unknown sale {sale_id}')

        payment_id = payload.get('id')
        payment_uuid = None
        if payment_id:
            try:
                payment_uuid = uuid.UUID(str(payment_id))
            except (ValueError, TypeError, AttributeError):
                payment_uuid = None

        payment_amount = money(payload.get('amount'))
        outstanding = money(sale.amount_on_credit)
        receipt = sale.receipt_number or str(sale.id)[:8]

        def _record_skipped(reason, message):
            skip_info = {
                'event_id': event_id_str,
                'event_type': 'CREDIT_PAYMENT',
                'payment_id': str(payment_id or ''),
                'sale_id': str(sale.id),
                'receipt_number': receipt,
                'customer_phone': payload.get('customer_phone') or sale.customer_phone,
                'queued_amount': str(payment_amount),
                'amount_paid': str(money(sale.amount_paid)),
                'amount_on_credit': str(outstanding),
                'reason': reason,
                'message': message,
            }
            stored_payload = dict(payload)
            stored_payload['_sync_skip'] = skip_info
            sync_event = SyncEvent(
                event_id=event_id,
                store=store,
                event_type='CREDIT_PAYMENT',
                payload=stored_payload,
                status=SyncEvent.Status.SKIPPED,
                processed_at=timezone.now(),
            )
            sync_event._skip_ledger_entry = True
            sync_event.save()
            logger.warning("SyncEvent %s skipped [%s]: %s", event_id_str, reason, message)
            return event_id_str, True, skip_info, None

        if payment_uuid and CreditPayment.objects.filter(pk=payment_uuid).exists():
            return _record_skipped(
                'DUPLICATE_PAYMENT_ID',
                f"Skipped duplicate credit payment {payment_amount} for receipt {receipt} (already recorded).",
            )

        if outstanding <= 0:
            return _record_skipped(
                'ALREADY_SETTLED',
                f"Skipped credit payment {payment_amount} for receipt {receipt}: credit is already settled.",
            )

        if payment_amount > outstanding:
            return _record_skipped(
                'EXCEEDS_REMAINING_CREDIT',
                f"Skipped credit payment {payment_amount} for receipt {receipt}: exceeds remaining credit {outstanding}.",
            )

        sync_event = SyncEvent(
            event_id=event_id,
            store=store,
            event_type='CREDIT_PAYMENT',
            payload=payload,
            status=SyncEvent.Status.PROCESSED,
            processed_at=timezone.now(),
        )
        sync_event._skip_ledger_entry = True
        sync_event.save()

        received_at = parse_datetime(str(payload.get('received_at') or '')) or timezone.now()
        payment = CreditPayment(
            sale=sale,
            customer_phone=payload.get('customer_phone') or sale.customer_phone,
            amount=payment_amount,
            received_by=_resolve_user(
                payload.get('received_by_id'),
                username=payload.get('received_by_username') or payload.get('cashier_name'),
            ),
            cashier_name=payload.get('cashier_name') or '',
            notes=payload.get('notes') or '',
            received_at=received_at,
        )
        if payment_uuid:
            payment.id = payment_uuid
        payment.save()
        apply_credit_payment(payment)
    return event_id_str, False, None, None


def _process_barcode_printed_event(event_id, event_id_str, store, payload, event_data):
    from .barcode import mark_variants_printed

    ids = payload.get('variant_ids') or []
    if payload.get('variant_id'):
        ids = list(ids) + [payload.get('variant_id')]
    with transaction.atomic():
        existing = SyncEvent.objects.filter(event_id=event_id).first()
        if existing:
            return event_id_str, True, None, None
        sync_event = SyncEvent(
            event_id=event_id,
            store=store,
            event_type='BARCODE_PRINTED',
            payload=payload,
            status=SyncEvent.Status.PROCESSED,
            processed_at=timezone.now(),
        )
        sync_event._skip_ledger_entry = True
        sync_event.save()
        changed = mark_variants_printed(ids, printed_at=payload.get('printed_at'))
        if not changed:
            skip_info = {
                'reason': 'already_printed',
                'message': 'Server already marked these barcodes printed.',
            }
            payload = dict(payload or {})
            payload['_sync_skip'] = skip_info
            sync_event.payload = payload
            sync_event.status = SyncEvent.Status.SKIPPED
            sync_event.save(update_fields=['payload', 'status'])
            return event_id_str, True, skip_info, None
    return event_id_str, False, None, None


def process_sync_batch(events_data, default_store, sync_source):
    """
    Process a collection of SyncEvents idempotently.
    """
    if not isinstance(events_data, list):
        events_data = [events_data]

    acked_event_ids = []
    processed_count = 0
    skipped_count = 0
    skipped_events = []
    errors = []

    for item in events_data:
        if not isinstance(item, dict):
            continue
        try:
            event_id_str, was_skipped, skip_info, err = process_single_sync_event(
                item, default_store, sync_source
            )
            if err:
                errors.append({"event_id": event_id_str, "error": err})
            elif was_skipped:
                skipped_count += 1
                acked_event_ids.append(event_id_str)
                if skip_info:
                    skipped_events.append(skip_info)
            else:
                processed_count += 1
                acked_event_ids.append(event_id_str)
        except Exception as exc:
            logger.exception("Error processing sync event: %s", exc)
            errors.append({"event": item, "error": str(exc)})

    return {
        "acked_event_ids": acked_event_ids,
        "processed_count": processed_count,
        "skipped_count": skipped_count,
        "skipped_events": skipped_events,
        "errors": errors,
    }


def server_events_for_store_queryset(store_identifier):
    """
    Retrieve events for one store, inbound transfers addressed to it, and all
    null-store events, including global catalog and warehouse inventory events.
    """
    store = resolve_store(store_identifier) if store_identifier else None
    unscoped_events = Q(store__isnull=True)
    if store is not None:
        source_transfers = Q(
            event_type='STOCK_TRANSFER',
            payload__from_store_id=store.pk,
        )
        return ServerEvent.objects.filter(
            Q(store=store) | source_transfers | unscoped_events
        )
    return ServerEvent.objects.filter(unscoped_events)


def get_server_events_for_store(store_identifier, after_seq=0, limit=500):
    """Return one store's ordered events and null-store events after a sequence."""
    queryset = server_events_for_store_queryset(store_identifier).filter(
        seq_id__gt=after_seq
    )

    limit = max(1, min(limit, 1000))
    return list(queryset.select_related('store').order_by('seq_id')[:limit])
