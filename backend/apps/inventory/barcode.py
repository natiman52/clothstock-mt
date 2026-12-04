from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import Variant
from .signals import log_server_event


def mark_variants_printed(variant_ids, printed_at=None):
    """
    Mark generated barcodes as PRINTED. Already-printed rows stay printed
    (backend wins). Filled manufacturer barcodes are never moved onto the
    print queue.
    """
    printed_at = printed_at or timezone.now()
    if isinstance(printed_at, str):
        printed_at = parse_datetime(printed_at) or timezone.now()

    ids = []
    for value in variant_ids or []:
        text = str(value or '').strip()
        if text:
            ids.append(text)
    if not ids:
        return []

    changed = []
    for variant in Variant.objects.filter(id__in=ids):
        if variant.barcode_status == Variant.BarcodeStatus.PRINTED:
            continue
        if variant.barcode_source == Variant.BarcodeSource.FILLED:
            continue
        variant.barcode_status = Variant.BarcodeStatus.PRINTED
        variant.printed_at = printed_at
        variant.save(update_fields=['barcode_status', 'printed_at', 'updated_at'])
        changed.append(variant)

    if changed:
        log_server_event(
            'BARCODE_PRINTED',
            store=None,
            payload={
                'variant_ids': [str(row.id) for row in changed],
                'printed_at': printed_at.isoformat(),
            },
        )
    return changed
