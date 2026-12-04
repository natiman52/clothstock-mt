from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0022_shopbanner'),
    ]

    operations = [
        migrations.AlterField(
            model_name='variant',
            name='price',
            field=models.DecimalField(
                decimal_places=2,
                help_text='Retail price in ERN',
                max_digits=12,
                verbose_name='Price (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='variant',
            name='cost',
            field=models.DecimalField(
                decimal_places=2,
                default=0.0,
                help_text='Unit cost in ERN',
                max_digits=12,
                verbose_name='Cost (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='stockledgerentry',
            name='unit_price',
            field=models.DecimalField(
                decimal_places=2,
                default=0.0,
                help_text='Selling price per unit snapshot at time of transaction, in ERN',
                max_digits=12,
                verbose_name='Unit price (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='stockledgerentry',
            name='unit_cost',
            field=models.DecimalField(
                decimal_places=2,
                default=0.0,
                help_text='Cost price per unit snapshot at time of transaction, in ERN',
                max_digits=12,
                verbose_name='Unit cost (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='sale',
            name='subtotal',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14, verbose_name='Subtotal (ERN)'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='discount_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14, verbose_name='Discount (ERN)'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='tax_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14, verbose_name='Tax (ERN)'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='total_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14, verbose_name='Total (ERN)'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='amount_paid',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14, verbose_name='Amount paid (ERN)'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='amount_on_credit',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14, verbose_name='Amount on credit (ERN)'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='credit_original_amount',
            field=models.DecimalField(
                decimal_places=2,
                default=0,
                help_text='Credit issued at sale time in ERN; not reduced by later repayments.',
                max_digits=14,
                verbose_name='Original credit (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='saleitem',
            name='unit_price',
            field=models.DecimalField(
                decimal_places=2,
                help_text='Selling price per unit at time of sale, in ERN',
                max_digits=12,
                verbose_name='Unit price (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='saleitem',
            name='unit_cost',
            field=models.DecimalField(
                decimal_places=2,
                default=0,
                help_text='Cost price per unit at time of sale, in ERN (for margin calculation)',
                max_digits=12,
                verbose_name='Unit cost (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='saleitem',
            name='discount_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=12, verbose_name='Discount (ERN)'),
        ),
        migrations.AlterField(
            model_name='saleitem',
            name='line_total',
            field=models.DecimalField(
                decimal_places=2,
                help_text='(unit_price * quantity) - discount_amount, in ERN',
                max_digits=14,
                verbose_name='Line total (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='discount',
            name='discount_type',
            field=models.CharField(
                choices=[('PERCENT', 'Percent'), ('AMOUNT', 'Fixed amount (ERN)')],
                default='PERCENT',
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name='discount',
            name='value',
            field=models.DecimalField(
                decimal_places=2,
                help_text='Percent value, or fixed amount in ERN when type is Fixed amount',
                max_digits=12,
            ),
        ),
        migrations.AlterField(
            model_name='customeraccount',
            name='balance',
            field=models.DecimalField(
                decimal_places=2,
                default=0,
                help_text='Outstanding credit balance in ERN',
                max_digits=14,
                verbose_name='Balance (ERN)',
            ),
        ),
        migrations.AlterField(
            model_name='creditpayment',
            name='amount',
            field=models.DecimalField(decimal_places=2, max_digits=14, verbose_name='Amount (ERN)'),
        ),
    ]
