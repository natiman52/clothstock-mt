from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone
import uuid


def seed_settings_and_paid(apps, schema_editor):
    OrganizationSettings = apps.get_model('inventory', 'OrganizationSettings')
    OrganizationSettings.objects.get_or_create(singleton_id=1, defaults={'tax_rate_percent': 0})
    Sale = apps.get_model('inventory', 'Sale')
    Sale.objects.filter(amount_paid=0, amount_on_credit=0).update(amount_paid=models.F('total_amount'))


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('inventory', '0014_alter_store_is_warehouse'),
    ]

    operations = [
        migrations.CreateModel(
            name='OrganizationSettings',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('singleton_id', models.PositiveSmallIntegerField(default=1, editable=False, unique=True)),
                ('tax_rate_percent', models.DecimalField(decimal_places=3, default=0, help_text='Current VAT/sales tax percent. Historical sales keep their own snapshot.', max_digits=6)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Organization settings',
                'verbose_name_plural': 'Organization settings',
            },
        ),
        migrations.CreateModel(
            name='Discount',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(max_length=150)),
                ('discount_type', models.CharField(choices=[('PERCENT', 'Percent'), ('AMOUNT', 'Fixed amount')], default='PERCENT', max_length=20)),
                ('value', models.DecimalField(decimal_places=2, max_digits=12)),
                ('is_active', models.BooleanField(db_index=True, default=True)),
                ('source', models.CharField(choices=[('ADMIN', 'Admin'), ('POS_ADHOC', 'POS ad-hoc')], db_index=True, default='ADMIN', max_length=20)),
                ('one_shot', models.BooleanField(default=False, help_text='If true, deactivate after the first sale that uses this discount.')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='created_discounts', to=settings.AUTH_USER_MODEL)),
                ('store', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='discounts', to='inventory.store')),
                ('variants', models.ManyToManyField(blank=True, help_text='Empty means the discount applies to the whole sale.', related_name='discounts', to='inventory.variant')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddField(
            model_name='sale',
            name='amount_on_credit',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14),
        ),
        migrations.AddField(
            model_name='sale',
            name='credit_original_amount',
            field=models.DecimalField(decimal_places=2, default=0, help_text='Credit issued at sale time; not reduced by later repayments.', max_digits=14),
        ),
        migrations.AddField(
            model_name='sale',
            name='amount_paid',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14),
        ),
        migrations.AddField(
            model_name='sale',
            name='cashier',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='sales', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='sale',
            name='customer_phone',
            field=models.CharField(blank=True, db_index=True, default='', max_length=40),
        ),
        migrations.AddField(
            model_name='sale',
            name='discount',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='sales', to='inventory.discount'),
        ),
        migrations.AddField(
            model_name='sale',
            name='discount_name',
            field=models.CharField(blank=True, default='', max_length=150),
        ),
        migrations.AddField(
            model_name='sale',
            name='discount_type',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='sale',
            name='discount_value',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=12),
        ),
        migrations.AddField(
            model_name='sale',
            name='tax_rate_percent',
            field=models.DecimalField(decimal_places=3, default=0, help_text='Tax rate applied at time of sale; not recalculated if admin rate changes.', max_digits=6),
        ),
        migrations.AddField(
            model_name='saleitem',
            name='discount',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='sale_items', to='inventory.discount'),
        ),
        migrations.AlterField(
            model_name='sale',
            name='payment_method',
            field=models.CharField(choices=[('CASH', 'Cash'), ('CARD', 'Card'), ('MOBILE', 'Mobile Money'), ('CREDIT', 'Credit'), ('MIXED', 'Mixed'), ('OTHER', 'Other')], db_index=True, default='CASH', max_length=20),
        ),
        migrations.CreateModel(
            name='CustomerAccount',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('phone', models.CharField(db_index=True, max_length=40, unique=True)),
                ('name', models.CharField(blank=True, default='', max_length=150)),
                ('balance', models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'ordering': ['phone'],
            },
        ),
        migrations.CreateModel(
            name='CreditPayment',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('customer_phone', models.CharField(db_index=True, max_length=40)),
                ('amount', models.DecimalField(decimal_places=2, max_digits=14)),
                ('cashier_name', models.CharField(blank=True, default='', max_length=150)),
                ('notes', models.TextField(blank=True, default='')),
                ('received_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('received_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='credit_payments', to=settings.AUTH_USER_MODEL)),
                ('sale', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='credit_payments', to='inventory.sale')),
            ],
            options={
                'ordering': ['-received_at'],
            },
        ),
        migrations.RunPython(seed_settings_and_paid, migrations.RunPython.noop),
    ]
