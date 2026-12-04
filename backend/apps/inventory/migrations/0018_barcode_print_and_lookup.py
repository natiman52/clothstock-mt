from django.db import migrations, models


def table_columns(schema_editor, table):
    connection = schema_editor.connection
    with connection.cursor() as cursor:
        description = connection.introspection.get_table_description(cursor, table)
    return {column.name for column in description}


def add_column_if_missing(schema_editor, model, name, field):
    if name in table_columns(schema_editor, model._meta.db_table):
        return
    field.set_attributes_from_name(name)
    schema_editor.add_field(model, field)


def ensure_columns_and_backfill(apps, schema_editor):
    Variant = apps.get_model('inventory', 'Variant')
    OrganizationSettings = apps.get_model('inventory', 'OrganizationSettings')
    connection = schema_editor.connection

    add_column_if_missing(
        schema_editor,
        Variant,
        'barcode_source',
        models.CharField(max_length=20, default='GENERATED'),
    )
    add_column_if_missing(
        schema_editor,
        Variant,
        'barcode_status',
        models.CharField(max_length=20, default='GENERATED'),
    )
    add_column_if_missing(
        schema_editor,
        Variant,
        'printed_at',
        models.DateTimeField(null=True, blank=True),
    )
    add_column_if_missing(
        schema_editor,
        OrganizationSettings,
        'barcode_lookup_api_key',
        models.CharField(max_length=255, default='', blank=True),
    )

    table = connection.ops.quote_name(Variant._meta.db_table)
    length_expr = 'CHAR_LENGTH(barcode)' if connection.vendor == 'mysql' else 'length(barcode)'
    with connection.cursor() as cursor:
        cursor.execute(
            f"UPDATE {table} SET barcode_source = 'GENERATED', barcode_status = 'GENERATED' "
            f"WHERE barcode LIKE '20%' AND {length_expr} = 13"
        )
        cursor.execute(
            f"UPDATE {table} SET barcode_source = 'FILLED', barcode_status = 'FILLED' "
            f"WHERE NOT (barcode LIKE '20%' AND {length_expr} = 13) OR barcode IS NULL"
        )


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0017_syncevent_skipped_status'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunPython(ensure_columns_and_backfill, migrations.RunPython.noop),
            ],
            state_operations=[
                migrations.AddField(
                    model_name='variant',
                    name='barcode_source',
                    field=models.CharField(
                        choices=[('FILLED', 'Filled'), ('GENERATED', 'Generated')],
                        db_index=True,
                        default='GENERATED',
                        max_length=20,
                    ),
                ),
                migrations.AddField(
                    model_name='variant',
                    name='barcode_status',
                    field=models.CharField(
                        choices=[
                            ('FILLED', 'Filled'),
                            ('GENERATED', 'Generated'),
                            ('PRINTED', 'Printed'),
                        ],
                        db_index=True,
                        default='GENERATED',
                        max_length=20,
                    ),
                ),
                migrations.AddField(
                    model_name='variant',
                    name='printed_at',
                    field=models.DateTimeField(blank=True, null=True),
                ),
                migrations.AddField(
                    model_name='organizationsettings',
                    name='barcode_lookup_api_key',
                    field=models.CharField(blank=True, default='', max_length=255),
                ),
            ],
        ),
    ]
