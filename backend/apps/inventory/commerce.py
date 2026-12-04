from django.db import transaction

from .models import CustomerAccount, Discount, OrganizationSettings, Sale
from .pricing import money


def snapshot_discount(discount):
    if not discount:
        return {
            'discount': None,
            'discount_name': '',
            'discount_type': '',
            'discount_value': 0,
        }
    return {
        'discount': discount,
        'discount_name': discount.name,
        'discount_type': discount.discount_type,
        'discount_value': discount.value,
    }


def upsert_customer_account(phone, name, delta):
    phone = str(phone or '').strip()
    if not phone:
        return None
    with transaction.atomic():
        account = CustomerAccount.objects.select_for_update().filter(phone=phone).first()
        if account is None:
            account = CustomerAccount.objects.create(
                phone=phone,
                name=name or '',
                balance=money(delta),
            )
            return account
        if name and not account.name:
            account.name = name
        account.balance = money(account.balance) + money(delta)
        account.save(update_fields=['name', 'balance', 'updated_at'])
        return account


def apply_sale_credit(sale):
    credit = money(sale.amount_on_credit)
    if credit <= 0:
        return
    if not str(sale.customer_phone or '').strip():
        raise ValueError('A customer phone number is required for credit sales.')
    if money(sale.credit_original_amount) == 0:
        sale.credit_original_amount = credit
        sale.save(update_fields=['credit_original_amount', 'updated_at'])
    upsert_customer_account(sale.customer_phone, sale.customer_name, credit)


def apply_credit_payment(payment):
    with transaction.atomic():
        sale = Sale.objects.select_for_update().get(pk=payment.sale_id)
        amount = money(payment.amount)
        if amount <= 0:
            raise ValueError('Credit payment must be greater than zero.')
        outstanding = money(sale.amount_on_credit)
        if amount > outstanding:
            raise ValueError('Payment is larger than the remaining credit on this sale.')
        sale.amount_on_credit = money(outstanding - amount)
        sale.amount_paid = money(sale.amount_paid) + amount
        sale.save(update_fields=['amount_on_credit', 'amount_paid', 'updated_at'])
        upsert_customer_account(
            payment.customer_phone or sale.customer_phone,
            sale.customer_name,
            -amount,
        )
        return sale


def deactivate_one_shot(discount):
    if discount and discount.one_shot and discount.is_active:
        discount.is_active = False
        discount.save(update_fields=['is_active', 'updated_at'])


def settings_payload():
    settings = OrganizationSettings.load()
    return {
        'tax_rate_percent': str(settings.tax_rate_percent),
        'updated_at': settings.updated_at.isoformat() if settings.updated_at else None,
    }
