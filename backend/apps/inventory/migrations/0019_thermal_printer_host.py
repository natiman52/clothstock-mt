from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0018_barcode_print_and_lookup'),
    ]

    operations = [
        migrations.AddField(
            model_name='organizationsettings',
            name='thermal_printer_host',
            field=models.CharField(blank=True, default='', max_length=255),
        ),
    ]
