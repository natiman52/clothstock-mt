from decimal import Decimal, ROUND_HALF_UP

TWOPLACES = Decimal('0.01')
ZERO = Decimal('0.00')


def money(value):
    return Decimal(str(value or 0)).quantize(TWOPLACES, rounding=ROUND_HALF_UP)


def discount_amount_for(base, discount_type, discount_value):
    base = money(base)
    value = money(discount_value)
    if base <= 0 or value <= 0:
        return ZERO
    kind = str(discount_type or '').upper()
    if kind == 'PERCENT':
        pct = min(value, Decimal('100.00'))
        amount = money(base * pct / Decimal('100'))
    else:
        amount = value
    if amount > base:
        amount = base
    return amount


def scoped_discount_base(items_data, discount=None):
    """
    Return the sum of line_total for items eligible for `discount`.
    When `discount` has no associated variants, every item is eligible.
    """
    if discount is None:
        return money(sum((money(i.get('line_total', 0)) for i in items_data), ZERO))
    scoped_ids = {str(pk) for pk in discount.variants.values_list('id', flat=True)}
    if not scoped_ids:
        return money(sum((money(i.get('line_total', 0)) for i in items_data), ZERO))
    eligible = ZERO
    for item in items_data:
        var = item.get('variant') or item.get('variant_id')
        vid = str(getattr(var, 'pk', var) or '')
        if vid in scoped_ids:
            eligible += money(item.get('line_total', 0))
    return money(eligible)


def compute_sale_totals(
    line_nets,
    sale_discount_type,
    sale_discount_value,
    tax_rate_percent,
    discount_base=None,
):
    subtotal = money(sum((money(item) for item in line_nets), ZERO))
    eligible_base = subtotal if discount_base is None else min(subtotal, money(discount_base))
    sale_discount = discount_amount_for(eligible_base, sale_discount_type, sale_discount_value)
    taxable = money(subtotal - sale_discount)
    tax_amount = money(taxable * money(tax_rate_percent) / Decimal('100'))
    total = money(taxable + tax_amount)
    return {
        'subtotal': subtotal,
        'discount_amount': sale_discount,
        'tax_amount': tax_amount,
        'total_amount': total,
        'taxable': taxable,
    }


def apply_variant_discount(line_net, discount, variant_id):
    if discount is None:
        return ZERO
    scoped_ids = {str(pk) for pk in discount.variants.values_list('id', flat=True)}
    if scoped_ids and str(variant_id) not in scoped_ids:
        return ZERO
    return discount_amount_for(line_net, discount.discount_type, discount.value)
