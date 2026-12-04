from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0016_discount_customer_fields'),
    ]

    operations = [
        migrations.AlterField(
            model_name='syncevent',
            name='status',
            field=models.CharField(
                choices=[
                    ('PENDING', 'Pending'),
                    ('PROCESSED', 'Processed'),
                    ('SKIPPED', 'Skipped'),
                    ('CONFLICT', 'Conflict'),
                    ('FAILED', 'Failed'),
                ],
                db_index=True,
                default='PENDING',
                max_length=50,
            ),
        ),
    ]
