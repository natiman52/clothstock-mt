from django.db import migrations, models
import django.db.models.deletion


def merge_warehouse_flag_inventory_into_null_store(apps, schema_editor):
    Store = apps.get_model('inventory', 'Store')
    StoreInventory = apps.get_model('inventory', 'StoreInventory')
    StockLedgerEntry = apps.get_model('inventory', 'StockLedgerEntry')
    Sale = apps.get_model('inventory', 'Sale')
    SyncEvent = apps.get_model('inventory', 'SyncEvent')
    StoreSyncState = apps.get_model('inventory', 'StoreSyncState')
    ServerEvent = apps.get_model('inventory', 'ServerEvent')

    for warehouse in Store.objects.filter(is_warehouse=True):
        for row in StoreInventory.objects.filter(store=warehouse):
            existing = StoreInventory.objects.filter(store__isnull=True, variant_id=row.variant_id).first()
            if existing:
                existing.quantity_on_hand += row.quantity_on_hand
                existing.save(update_fields=['quantity_on_hand'])
                row.delete()
            else:
                row.store = None
                row.save(update_fields=['store'])
        StockLedgerEntry.objects.filter(store=warehouse).update(store=None)
        Sale.objects.filter(store=warehouse).update(store=None)
        SyncEvent.objects.filter(store=warehouse).update(store=None)
        StoreSyncState.objects.filter(store=warehouse).update(store=None)
        ServerEvent.objects.filter(store=warehouse).update(store=None)


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0012_remove_acknowledged_sync'),
    ]

    operations = [
        migrations.AlterField(
            model_name='sale',
            name='store',
            field=models.ForeignKey(
                blank=True,
                help_text='Null for sales made in central warehouse (store=null) POS mode.',
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='sales',
                to='inventory.store',
            ),
        ),
        migrations.AlterField(
            model_name='syncevent',
            name='store',
            field=models.ForeignKey(
                blank=True,
                help_text='Null when the event was produced by a central-warehouse (store=null) POS.',
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='sync_events',
                to='inventory.store',
            ),
        ),
        migrations.AlterField(
            model_name='storesyncstate',
            name='store',
            field=models.ForeignKey(
                blank=True,
                help_text='Null for a POS enrolled against central warehouse (store=null) inventory.',
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='sync_states',
                to='inventory.store',
            ),
        ),
        migrations.RemoveConstraint(
            model_name='storesyncstate',
            name='unique_store_sync_device',
        ),
        migrations.AddConstraint(
            model_name='storesyncstate',
            constraint=models.UniqueConstraint(
                condition=models.Q(('store__isnull', False)),
                fields=('store', 'device_id'),
                name='unique_store_sync_device',
            ),
        ),
        migrations.AddConstraint(
            model_name='storesyncstate',
            constraint=models.UniqueConstraint(
                condition=models.Q(('store__isnull', True)),
                fields=('device_id',),
                name='unique_storage_sync_device',
            ),
        ),
        migrations.RunPython(merge_warehouse_flag_inventory_into_null_store, migrations.RunPython.noop),
    ]
