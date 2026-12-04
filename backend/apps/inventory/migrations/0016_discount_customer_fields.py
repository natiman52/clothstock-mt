from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0015_sales_tax_discount_credit'),
    ]

    operations = [
        migrations.AddField(
            model_name='discount',
            name='customer_name',
            field=models.CharField(blank=True, default='', max_length=150),
        ),
        migrations.AddField(
            model_name='discount',
            name='customer_phone',
            field=models.CharField(blank=True, db_index=True, default='', max_length=40),
        ),
    ]
