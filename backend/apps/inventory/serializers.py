from rest_framework import serializers
from django.db import transaction
from .models import (
    Category,
    Store,
    Product,
    ProductImage,
    ShopBanner,
    Variant,
    StoreInventory,
    ServerEvent,
    SyncEvent,
    StockLedgerEntry,
    Sale,
    SaleItem,
    OrganizationSettings,
    Discount,
    CustomerAccount,
    CreditPayment,
)
from .pricing import compute_sale_totals, money, scoped_discount_base
from .commerce import apply_sale_credit, deactivate_one_shot, snapshot_discount


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(source='products.count', read_only=True)

    class Meta:
        model = Category
        fields = [
            'id',
            'name',
            'code',
            'description',
            'is_active',
            'product_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']
        extra_kwargs = {
            'code': {'required': False},
        }


class StoreSerializer(serializers.ModelSerializer):
    is_warehouse = serializers.BooleanField(read_only=True)

    class Meta:
        model = Store
        fields = [
            'id',
            'name',
            'code',
            'address',
            'phone',
            'is_warehouse',
            'is_active',
            'created_at',
            'updated_at',
        ]

    def create(self, validated_data):
        validated_data['is_warehouse'] = False
        return super().create(validated_data)


def _normalize_option(value, label):
    text = str(value or '').strip()
    if not text:
        raise serializers.ValidationError(f'{label} is required.')
    return text


class NestedVariantCreateSerializer(serializers.ModelSerializer):
    initial_quantity = serializers.IntegerField(min_value=0, required=False, default=0)

    class Meta:
        model = Variant
        fields = [
            'size',
            'color',
            'sku',
            'barcode',
            'barcode_source',
            'barcode_status',
            'printed_at',
            'price',
            'cost',
            'is_active',
            'initial_quantity',
        ]
        read_only_fields = ['barcode_source', 'barcode_status', 'printed_at']
        extra_kwargs = {
            'sku': {'required': False, 'allow_blank': True},
            'barcode': {'required': False, 'allow_blank': True, 'allow_null': True},
            'is_active': {'required': False},
        }

    def validate_size(self, value):
        return _normalize_option(value, 'Size')

    def validate_color(self, value):
        return _normalize_option(value, 'Color')

    def validate_initial_quantity(self, value):
        if value is None:
            return 0
        if value < 0:
            raise serializers.ValidationError('Initial quantity cannot be negative.')
        return value


def variant_stock_on_hand(variant):
    inventories = getattr(variant, '_prefetched_objects_cache', {}).get('store_inventories')
    if inventories is None:
        inventories = variant.store_inventories.all()
    return sum(int(row.quantity_on_hand or 0) for row in inventories)


class VariantSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_style_code = serializers.CharField(source='product.style_code', read_only=True)
    initial_quantity = serializers.IntegerField(min_value=1, write_only=True, required=False)
    quantity_on_hand = serializers.SerializerMethodField()
    store_stock = serializers.SerializerMethodField()

    class Meta:
        model = Variant
        fields = [
            'id',
            'product',
            'product_name',
            'product_style_code',
            'sku',
            'barcode',
            'barcode_source',
            'barcode_status',
            'printed_at',
            'size',
            'color',
            'price',
            'cost',
            'is_active',
            'initial_quantity',
            'quantity_on_hand',
            'store_stock',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'barcode_source',
            'barcode_status',
            'printed_at',
            'quantity_on_hand',
            'store_stock',
            'created_at',
            'updated_at',
        ]
        extra_kwargs = {
            'sku': {'required': False},
            'barcode': {'required': False},
        }

    def get_quantity_on_hand(self, obj):
        return variant_stock_on_hand(obj)

    def get_store_stock(self, obj):
        inventories = getattr(obj, '_prefetched_objects_cache', {}).get('store_inventories')
        if inventories is None:
            inventories = obj.store_inventories.select_related('store').all()
        rows = []
        for item in inventories:
            qty = int(item.quantity_on_hand or 0)
            store = item.store
            rows.append({
                'store_id': store.id if store else None,
                'store_code': store.code if store else 'STORAGE',
                'store_name': store.name if store else 'Central Storage',
                'quantity': qty,
            })
        return rows

    def validate_size(self, value):
        return _normalize_option(value, 'Size')

    def validate_color(self, value):
        return _normalize_option(value, 'Color')

    def validate(self, attrs):
        from .stocking import similar_variant_exists

        size = attrs.get('size', getattr(self.instance, 'size', ''))
        color = attrs.get('color', getattr(self.instance, 'color', ''))
        product = attrs.get('product') or getattr(self.instance, 'product', None)
        if similar_variant_exists(
            product,
            size,
            color,
            exclude_pk=self.instance.pk if self.instance else None,
        ):
            raise serializers.ValidationError(
                'A variant with this size and color already exists for this product.'
            )
        if self.instance is None:
            qty = attrs.get('initial_quantity')
            if qty is None:
                raise serializers.ValidationError({
                    'initial_quantity': 'Initial quantity is required and must be at least 1.',
                })
            if qty < 1:
                raise serializers.ValidationError({
                    'initial_quantity': 'Initial quantity cannot be zero.',
                })
        return attrs

    def create(self, validated_data):
        from .stocking import seed_central_storage_stock

        qty = validated_data.pop('initial_quantity')
        sku = (validated_data.get('sku') or '').strip()
        barcode = (validated_data.get('barcode') or '').strip()
        if sku:
            validated_data['sku'] = sku
        else:
            validated_data.pop('sku', None)
        if barcode:
            validated_data['barcode'] = barcode
        else:
            validated_data.pop('barcode', None)
        with transaction.atomic():
            variant = super().create(validated_data)
            seed_central_storage_stock(variant, qty)
            return variant


class ProductImageSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ['id', 'product', 'image', 'image_url', 'alt_text', 'sort_order', 'is_primary', 'created_at']
        read_only_fields = ['id', 'image_url', 'created_at']
        extra_kwargs = {
            'image': {'write_only': True, 'required': False},
            'product': {'required': False},
        }

    def get_image_url(self, instance):
        if not instance.image:
            return None
        request = self.context.get('request')
        url = instance.image.url
        if request:
            return request.build_absolute_uri(url)
        return url

    def validate_image(self, value):
        if value and value.size > 8 * 1024 * 1024:
            raise serializers.ValidationError('Images must be 8 MB or smaller.')
        return value

    def validate(self, attrs):
        if self.instance is None and not attrs.get('product'):
            raise serializers.ValidationError({'product': 'Product is required.'})
        return attrs

    def create(self, validated_data):
        if not validated_data.get('image'):
            raise serializers.ValidationError({'image': 'Choose an image file.'})
        if not ProductImage.objects.filter(product=validated_data['product']).exists():
            validated_data['is_primary'] = True
        return super().create(validated_data)


class ShopBannerSerializer(serializers.ModelSerializer):
    image_display_url = serializers.SerializerMethodField()

    class Meta:
        model = ShopBanner
        fields = [
            'id',
            'kicker',
            'title',
            'body',
            'cta_label',
            'cta_href',
            'image',
            'image_url',
            'image_display_url',
            'alt_text',
            'sort_order',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'image_display_url', 'created_at', 'updated_at']
        extra_kwargs = {
            'image': {'write_only': True, 'required': False},
        }

    def get_image_display_url(self, instance):
        request = self.context.get('request')
        if instance.image:
            url = instance.image.url
            if request:
                return request.build_absolute_uri(url)
            return url
        return instance.image_url or None

    def validate_image(self, value):
        if value and value.size > 8 * 1024 * 1024:
            raise serializers.ValidationError('Images must be 8 MB or smaller.')
        return value

    def validate(self, attrs):
        image = attrs.get('image')
        image_url = attrs.get('image_url')
        if self.instance is None:
            if not image and not (image_url or '').strip():
                raise serializers.ValidationError({'image': 'Upload a photo or provide an image URL.'})
        elif image is None and not (image_url if image_url is not None else self.instance.image_url) and not self.instance.image:
            raise serializers.ValidationError({'image': 'Upload a photo or provide an image URL.'})
        return attrs


class ProductSerializer(serializers.ModelSerializer):
    variants = NestedVariantCreateSerializer(many=True, required=False, write_only=True)
    images = ProductImageSerializer(many=True, read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True, default=None)
    category_code = serializers.CharField(source='category.code', read_only=True, default=None)
    total_stock = serializers.SerializerMethodField()
    inventory_value_retail = serializers.SerializerMethodField()
    inventory_value_cost = serializers.SerializerMethodField()
    primary_image_url = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id',
            'name',
            'style_code',
            'description',
            'category',
            'category_name',
            'category_code',
            'is_active',
            'variants',
            'images',
            'primary_image_url',
            'total_stock',
            'inventory_value_retail',
            'inventory_value_cost',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'images',
            'primary_image_url',
            'total_stock',
            'inventory_value_retail',
            'inventory_value_cost',
            'created_at',
            'updated_at',
        ]
        extra_kwargs = {
            'style_code': {'required': False},
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['variants'] = VariantSerializer(instance.variants.all(), many=True).data
        return data

    def _variant_rows(self, instance):
        return list(instance.variants.all())

    def get_total_stock(self, instance):
        return sum(variant_stock_on_hand(variant) for variant in self._variant_rows(instance))

    def get_inventory_value_retail(self, instance):
        return round(sum(
            variant_stock_on_hand(variant) * float(variant.price or 0)
            for variant in self._variant_rows(instance)
        ), 2)

    def get_inventory_value_cost(self, instance):
        return round(sum(
            variant_stock_on_hand(variant) * float(variant.cost or 0)
            for variant in self._variant_rows(instance)
        ), 2)

    def get_primary_image_url(self, instance):
        images = list(instance.images.all()) if hasattr(instance, 'images') else []
        chosen = next((row for row in images if row.is_primary), None) or (images[0] if images else None)
        if not chosen or not chosen.image:
            return None
        request = self.context.get('request')
        url = chosen.image.url
        if request:
            return request.build_absolute_uri(url)
        return url

    def validate(self, attrs):
        from .stocking import option_key

        if self.instance is None:
            variants = list(attrs.get('variants') or [])
            seen = set()
            stocked = []
            for row in variants:
                key = option_key(row.get('size'), row.get('color'))
                if key in seen:
                    raise serializers.ValidationError({
                        'variants': 'Each size and color pair must be unique. Similar variants are not allowed.',
                    })
                seen.add(key)
                qty = int(row.get('initial_quantity') or 0)
                if qty >= 1:
                    stocked.append(row)
            if not stocked:
                raise serializers.ValidationError({
                    'variants': 'Enter quantity of 1 or more on at least one variant. Rows with 0 stock are skipped.',
                })
            attrs['variants'] = stocked
        return attrs

    def create(self, validated_data):
        from .stocking import seed_central_storage_stock

        variants_data = validated_data.pop('variants', [])
        with transaction.atomic():
            product = Product.objects.create(**validated_data)
            for row in variants_data:
                qty = row.pop('initial_quantity')
                sku = (row.get('sku') or '').strip()
                barcode = (row.get('barcode') or '').strip()
                if not sku:
                    row.pop('sku', None)
                if not barcode:
                    row.pop('barcode', None)
                variant = Variant(product=product, **row)
                variant.save()
                seed_central_storage_stock(variant, qty)
            return product

    def update(self, instance, validated_data):
        validated_data.pop('variants', None)
        return super().update(instance, validated_data)


class StoreInventorySerializer(serializers.ModelSerializer):
    store_name = serializers.CharField(source='store.name', read_only=True, default='Central Storage (Warehouse)')
    store_code = serializers.CharField(source='store.code', read_only=True, default='STORAGE')
    variant_sku = serializers.CharField(source='variant.sku', read_only=True)
    variant_barcode = serializers.CharField(source='variant.barcode', read_only=True)
    variant_size = serializers.CharField(source='variant.size', read_only=True)
    variant_color = serializers.CharField(source='variant.color', read_only=True)
    product_name = serializers.CharField(source='variant.product.name', read_only=True)
    is_storage = serializers.SerializerMethodField()

    class Meta:
        model = StoreInventory
        fields = [
            'id',
            'store',
            'store_name',
            'store_code',
            'is_storage',
            'variant',
            'variant_sku',
            'variant_barcode',
            'variant_size',
            'variant_color',
            'product_name',
            'quantity_on_hand',
            'created_at',
            'updated_at',
        ]

    def get_is_storage(self, obj):
        return obj.store is None


class InventoryWorkflowSerializer(serializers.Serializer):
    product_id = serializers.PrimaryKeyRelatedField(
        source='product',
        queryset=Product.objects.all(),
    )
    variant_id = serializers.PrimaryKeyRelatedField(
        source='variant',
        queryset=Variant.objects.all(),
    )
    store_id = serializers.PrimaryKeyRelatedField(
        source='store',
        queryset=Store.objects.all(),
        allow_null=True,
    )
    action = serializers.ChoiceField(choices=('create', 'update'))
    inventory_id = serializers.PrimaryKeyRelatedField(
        source='inventory',
        queryset=StoreInventory.objects.select_related('variant', 'store'),
        required=False,
    )
    quantity_on_hand = serializers.IntegerField()
    notes = serializers.CharField(required=False, allow_blank=True, default='')

    def validate(self, attrs):
        product = attrs['product']
        variant = attrs['variant']
        store = attrs['store']
        action = attrs['action']
        inventory = attrs.get('inventory')

        if variant.product_id != product.pk:
            raise serializers.ValidationError({
                'variant_id': {
                    'code': 'product_mismatch',
                    'detail': 'The selected variant does not belong to the selected product.',
                }
            })

        if action == 'update':
            if inventory is None:
                raise serializers.ValidationError({
                    'inventory_id': {
                        'code': 'required_for_update',
                        'detail': 'Select an existing stock record to update.',
                    }
                })
            if inventory.variant_id != variant.pk:
                raise serializers.ValidationError({
                    'inventory_id': {
                        'code': 'variant_mismatch',
                        'detail': 'The selected stock record belongs to a different variant.',
                    }
                })
            if inventory.store_id != (store.pk if store else None):
                raise serializers.ValidationError({
                    'inventory_id': {
                        'code': 'store_mismatch',
                        'detail': 'The selected stock record belongs to a different location.',
                    }
                })
        else:
            if attrs['quantity_on_hand'] < 1:
                raise serializers.ValidationError({
                    'quantity_on_hand': 'Initial quantity cannot be zero. Enter 1 or more.',
                })
            if inventory is not None:
                raise serializers.ValidationError({
                    'inventory_id': {
                        'code': 'not_allowed_for_create',
                        'detail': 'Do not select an existing stock record when creating one.',
                    }
                })
            if StoreInventory.objects.filter(store=store, variant=variant).exists():
                raise serializers.ValidationError({
                    'action': {
                        'code': 'stock_record_exists',
                        'detail': 'A stock record already exists for this variant and location. Select it to update.',
                    }
                })

        return attrs


class TransferInventorySerializer(serializers.Serializer):
    variant_id = serializers.CharField(help_text="Variant UUID, SKU, or Barcode")
    from_store = serializers.CharField(required=False, allow_null=True, allow_blank=True, default=None, help_text="Source store ID/code or null/storage for warehouse")
    to_store = serializers.CharField(required=False, allow_null=True, allow_blank=True, default=None, help_text="Target store ID/code or null/storage for warehouse")
    quantity = serializers.IntegerField(min_value=1, help_text="Quantity of units to transfer")
    notes = serializers.CharField(required=False, allow_blank=True, default='')


class AdjustInventorySerializer(serializers.Serializer):
    variant_id = serializers.CharField(help_text="Variant UUID, SKU, or Barcode")
    store = serializers.CharField(required=False, allow_null=True, allow_blank=True, default=None, help_text="Store ID/code or null/storage for central warehouse")
    type = serializers.ChoiceField(choices=['add', 'subtract', 'set'], default='add', help_text="'add' increments stock, 'subtract' decrements stock, 'set' overrides absolute stock")
    quantity = serializers.IntegerField(min_value=0, help_text="Units to add/subtract, or absolute target level when type is 'set'")
    reason = serializers.ChoiceField(
        choices=[
            ('STOCK_ADJUSTMENT', 'Stock Adjustment'),
            ('RETURN', 'Customer Return'),
            ('STOCKTAKE_RECONCILIATION', 'Stocktake Reconciliation'),
            ('WAREHOUSE_TRANSFER', 'Warehouse Transfer'),
        ],
        default='STOCK_ADJUSTMENT'
    )
    notes = serializers.CharField(required=False, allow_blank=True, default='')


class ServerEventSerializer(serializers.ModelSerializer):
    store_code = serializers.CharField(source='store.code', read_only=True, allow_null=True)

    class Meta:
        model = ServerEvent
        fields = [
            'seq_id',
            'store',
            'store_code',
            'event_type',
            'payload',
            'created_at',
        ]
        read_only_fields = ['seq_id', 'created_at']


class SyncEventSerializer(serializers.ModelSerializer):
    store_code = serializers.CharField(source='store.code', read_only=True)

    class Meta:
        model = SyncEvent
        fields = [
            'event_id',
            'store',
            'store_code',
            'event_type',
            'payload',
            'status',
            'processed_at',
            'created_at',
        ]
        read_only_fields = ['processed_at', 'created_at']


class SyncSignatureSerializer(serializers.Serializer):
    algorithm = serializers.ChoiceField(choices=['HMAC-SHA256'])
    value = serializers.RegexField(regex=r'^[a-f0-9]{64}$')


class StoreExportEventSerializer(serializers.Serializer):
    event_id = serializers.UUIDField()
    local_seq = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    event_type = serializers.CharField(max_length=100)
    created_at = serializers.DateTimeField()
    payload = serializers.DictField()


class StoreExportSerializer(serializers.Serializer):
    schema_version = serializers.ChoiceField(choices=['1.0'])
    file_type = serializers.ChoiceField(choices=['clothstock.store-export'])
    batch_id = serializers.UUIDField()
    store_id = serializers.CharField(max_length=100)
    device_id = serializers.CharField(max_length=128)
    app_version = serializers.CharField(max_length=64, allow_blank=True)
    exported_at = serializers.DateTimeField()
    last_applied_seq = serializers.IntegerField(min_value=0)
    pending_events = StoreExportEventSerializer(many=True, max_length=1000)
    signature = SyncSignatureSerializer()


class SyncRegisterSerializer(serializers.Serializer):
    store_id = serializers.CharField(max_length=100, required=False, allow_blank=True, default='storage')
    device_id = serializers.CharField(max_length=128)
    app_version = serializers.CharField(max_length=64, required=False, allow_blank=True, default='')


class SyncStateUpdateSerializer(serializers.Serializer):
    device_id = serializers.CharField(max_length=128)
    store_id = serializers.CharField(max_length=100, required=False, allow_blank=True)
    last_applied_seq = serializers.IntegerField(min_value=0)
    app_version = serializers.CharField(max_length=64, required=False, allow_blank=True)


class StockLedgerEntrySerializer(serializers.ModelSerializer):
    store_name = serializers.CharField(source='store.name', read_only=True, default=None)
    store_code = serializers.CharField(source='store.code', read_only=True, default=None)
    variant_sku = serializers.CharField(source='variant.sku', read_only=True, default=None)
    variant_barcode = serializers.CharField(source='variant.barcode', read_only=True, default=None)
    product_name = serializers.CharField(source='variant.product.name', read_only=True, default=None)

    class Meta:
        model = StockLedgerEntry
        fields = [
            'id',
            'store',
            'store_name',
            'store_code',
            'variant',
            'variant_sku',
            'variant_barcode',
            'product_name',
            'delta',
            'resulting_balance',
            'unit_price',
            'unit_cost',
            'reason',
            'sync_source',
            'timestamp',
            'sync_event',
            'server_event',
            'notes',
        ]
        read_only_fields = ['id', 'timestamp']


# ─────────────────────────────────────────────────────────────────────────────
# Sale & SaleItem Serializers
# ─────────────────────────────────────────────────────────────────────────────

class OrganizationSettingsSerializer(serializers.ModelSerializer):
    has_barcode_lookup_key = serializers.SerializerMethodField()
    currency_code = serializers.SerializerMethodField()

    class Meta:
        model = OrganizationSettings
        fields = [
            'tax_rate_percent',
            'currency_code',
            'barcode_lookup_api_key',
            'has_barcode_lookup_key',
            'thermal_printer_host',
            'updated_at',
        ]
        read_only_fields = ['currency_code', 'has_barcode_lookup_key', 'updated_at']
        extra_kwargs = {
            'barcode_lookup_api_key': {'write_only': True, 'required': False, 'allow_blank': True},
        }

    def get_currency_code(self, obj):
        from django.conf import settings as django_settings
        return getattr(django_settings, 'CURRENCY_CODE', 'ERN')

    def get_has_barcode_lookup_key(self, obj):
        from django.conf import settings as django_settings
        return bool((obj.barcode_lookup_api_key or '').strip() or getattr(django_settings, 'BARCODE_LOOKUP_API_KEY', ''))

    def validate_tax_rate_percent(self, value):
        if value is None or value < 0 or value > 100:
            raise serializers.ValidationError('Tax rate percent must be between 0 and 100.')
        return value


class DiscountSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source='created_by.username', read_only=True, default='')
    store_name = serializers.CharField(source='store.name', read_only=True, default='')
    variant_ids = serializers.PrimaryKeyRelatedField(
        source='variants',
        many=True,
        queryset=Variant.objects.all(),
        required=False,
    )
    variants_detail = serializers.SerializerMethodField()
    usage_count = serializers.SerializerMethodField()

    class Meta:
        model = Discount
        fields = [
            'id',
            'name',
            'discount_type',
            'value',
            'is_active',
            'source',
            'one_shot',
            'store',
            'store_name',
            'created_by',
            'created_by_name',
            'variant_ids',
            'variants_detail',
            'customer_name',
            'customer_phone',
            'usage_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def get_variants_detail(self, obj):
        return [
            {
                'id': str(v.id),
                'sku': v.sku,
                'product_name': v.product.name if v.product else '',
            }
            for v in obj.variants.select_related('product').all()
        ]

    def get_usage_count(self, obj):
        return obj.sales.count()

    def create(self, validated_data):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if request and getattr(user, 'is_authenticated', False):
            validated_data.setdefault('created_by', user)
            is_owner = bool(
                user.is_superuser
                or user.is_staff
                or getattr(user, 'status', '') == 'owner'
            )
            if not is_owner:
                validated_data['source'] = Discount.Source.POS_ADHOC
        if not validated_data.get('source'):
            validated_data['source'] = Discount.Source.ADMIN
        return super().create(validated_data)

    def validate_value(self, value):
        if value is None or value < 0:
            raise serializers.ValidationError('Discount value cannot be negative.')
        return value

    def validate(self, attrs):
        kind = attrs.get('discount_type') or getattr(self.instance, 'discount_type', Discount.Type.PERCENT)
        val = attrs.get('value') if 'value' in attrs else getattr(self.instance, 'value', 0)
        if kind == Discount.Type.PERCENT and val is not None and val > 100:
            raise serializers.ValidationError({'value': 'Percentage discount cannot exceed 100%.'})
        return attrs


class CreditPaymentSerializer(serializers.ModelSerializer):
    received_by_name = serializers.CharField(source='received_by.username', read_only=True, default='')

    class Meta:
        model = CreditPayment
        fields = [
            'id',
            'sale',
            'customer_phone',
            'amount',
            'received_by',
            'received_by_name',
            'cashier_name',
            'notes',
            'received_at',
            'created_at',
        ]
        read_only_fields = ['id', 'received_by', 'created_at']


class CustomerAccountSerializer(serializers.ModelSerializer):
    credit_sales_count = serializers.SerializerMethodField()
    open_credit_sales_count = serializers.SerializerMethodField()
    total_credit_issued = serializers.SerializerMethodField()
    total_repaid = serializers.SerializerMethodField()
    last_credit_at = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()

    class Meta:
        model = CustomerAccount
        fields = [
            'id',
            'phone',
            'name',
            'balance',
            'credit_sales_count',
            'open_credit_sales_count',
            'total_credit_issued',
            'total_repaid',
            'last_credit_at',
            'payment_status',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'balance', 'created_at', 'updated_at']

    def _credit_sales_qs(self, obj):
        return Sale.objects.filter(
            status=Sale.Status.COMPLETED,
            customer_phone=obj.phone,
            credit_original_amount__gt=0,
        )

    def get_credit_sales_count(self, obj):
        if hasattr(obj, 'ann_credit_sales_count') and obj.ann_credit_sales_count is not None:
            return int(obj.ann_credit_sales_count)
        return self._credit_sales_qs(obj).count()

    def get_open_credit_sales_count(self, obj):
        if hasattr(obj, 'ann_open_credit_sales_count') and obj.ann_open_credit_sales_count is not None:
            return int(obj.ann_open_credit_sales_count)
        return self._credit_sales_qs(obj).filter(amount_on_credit__gt=0).count()

    def get_total_credit_issued(self, obj):
        if hasattr(obj, 'ann_total_credit_issued') and obj.ann_total_credit_issued is not None:
            return str(money(obj.ann_total_credit_issued))
        from django.db.models import Sum
        agg = self._credit_sales_qs(obj).aggregate(total=Sum('credit_original_amount'))
        return str(money(agg['total'] or 0))

    def get_total_repaid(self, obj):
        issued = money(self.get_total_credit_issued(obj))
        balance = money(obj.balance)
        return str(max(money(0), money(issued - balance)))

    def get_last_credit_at(self, obj):
        if hasattr(obj, 'ann_last_credit_at'):
            dt = obj.ann_last_credit_at
            return dt.isoformat() if dt else None
        latest = self._credit_sales_qs(obj).order_by('-sold_at').values_list('sold_at', flat=True).first()
        return latest.isoformat() if latest else None

    def get_payment_status(self, obj):
        balance = money(obj.balance)
        if balance <= 0:
            return 'SETTLED'
        issued = money(self.get_total_credit_issued(obj))
        if issued > 0 and balance < issued:
            return 'PARTIAL'
        return 'UNPAID'


class SaleItemSerializer(serializers.ModelSerializer):
    """
    Serializer for individual line items within a Sale.
    - Read: enriched with variant SKU, size, color, and product name.
    - Write: accepts variant (FK), quantity, unit_price, unit_cost, discount_amount.
      line_total is auto-computed if not provided.
    """
    variant_sku      = serializers.CharField(source='variant.sku',          read_only=True)
    variant_size     = serializers.CharField(source='variant.size',         read_only=True)
    variant_color    = serializers.CharField(source='variant.color',        read_only=True)
    product_name     = serializers.CharField(source='variant.product.name', read_only=True)

    class Meta:
        model  = SaleItem
        fields = [
            'id',
            'variant',
            'variant_sku',
            'variant_size',
            'variant_color',
            'product_name',
            'quantity',
            'unit_price',
            'unit_cost',
            'discount',
            'discount_amount',
            'line_total',
            'ledger_entry',
        ]
        read_only_fields = ['id', 'ledger_entry']

    def validate(self, attrs):
        # Auto-compute line_total when not explicitly provided
        if 'line_total' not in attrs or attrs.get('line_total') is None:
            unit_price      = attrs.get('unit_price', 0)
            quantity        = attrs.get('quantity', 1)
            discount_amount = attrs.get('discount_amount', 0)
            attrs['line_total'] = (unit_price * quantity) - discount_amount
        return attrs


class SaleItemWriteSerializer(SaleItemSerializer):
    """Write-only alias used inside SaleWriteSerializer (no nested read fields needed)."""
    pass


class SaleSerializer(serializers.ModelSerializer):
    """
    Read serializer — includes nested items, credit payments, and store_code for display.
    """
    items      = SaleItemSerializer(many=True, read_only=True)
    credit_payments = CreditPaymentSerializer(many=True, read_only=True)
    store_code = serializers.CharField(source='store.code', read_only=True, default='STORAGE')
    store_name = serializers.CharField(source='store.name', read_only=True, default='Central Storage')
    item_count = serializers.IntegerField(source='items.count',            read_only=True)
    is_discounted = serializers.SerializerMethodField()
    cashier_username = serializers.CharField(source='cashier.username', read_only=True, default='')

    class Meta:
        model  = Sale
        fields = [
            'id',
            'store',
            'store_code',
            'store_name',
            'sync_event',
            'receipt_number',
            'sold_at',
            'payment_method',
            'status',
            'subtotal',
            'discount',
            'discount_name',
            'discount_type',
            'discount_value',
            'discount_amount',
            'is_discounted',
            'tax_rate_percent',
            'tax_amount',
            'total_amount',
            'amount_paid',
            'amount_on_credit',
            'credit_original_amount',
            'credit_payments',
            'cashier',
            'cashier_name',
            'cashier_username',
            'customer_name',
            'customer_phone',
            'notes',
            'item_count',
            'items',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_is_discounted(self, obj):
        return money(obj.discount_amount) > 0 or obj.discount_id is not None


class CustomerAccountDetailSerializer(CustomerAccountSerializer):
    sales = serializers.SerializerMethodField()
    credit_payments = serializers.SerializerMethodField()

    class Meta(CustomerAccountSerializer.Meta):
        fields = CustomerAccountSerializer.Meta.fields + ['sales', 'credit_payments']

    def get_sales(self, obj):
        qs = (
            Sale.objects.select_related('store', 'discount', 'cashier')
            .prefetch_related('items', 'items__variant', 'items__variant__product', 'credit_payments', 'credit_payments__received_by')
            .filter(customer_phone=obj.phone, credit_original_amount__gt=0)
            .order_by('-sold_at')
        )
        return SaleSerializer(qs, many=True).data

    def get_credit_payments(self, obj):
        qs = (
            CreditPayment.objects.select_related('sale', 'received_by')
            .filter(customer_phone=obj.phone)
            .order_by('-received_at')
        )
        return CreditPaymentSerializer(qs, many=True).data


class SaleWriteSerializer(serializers.ModelSerializer):
    """
    Write serializer — accepts nested items and auto-computes monetary totals
    when subtotal / total_amount are omitted.

    Atomic: the Sale and all SaleItems are saved in a single DB transaction.
    """
    items = SaleItemWriteSerializer(many=True)

    class Meta:
        model  = Sale
        fields = [
            'id',
            'store',
            'sync_event',
            'receipt_number',
            'sold_at',
            'payment_method',
            'status',
            'subtotal',
            'discount',
            'discount_name',
            'discount_type',
            'discount_value',
            'discount_amount',
            'tax_rate_percent',
            'tax_amount',
            'total_amount',
            'amount_paid',
            'amount_on_credit',
            'credit_original_amount',
            'cashier',
            'cashier_name',
            'customer_name',
            'customer_phone',
            'notes',
            'items',
        ]
        read_only_fields = ['id']
        extra_kwargs = {
            'subtotal':        {'required': False},
            'discount_amount': {'required': False},
            'tax_amount':      {'required': False},
            'total_amount':    {'required': False},
            'tax_rate_percent': {'required': False},
            'amount_paid': {'required': False},
            'amount_on_credit': {'required': False},
        }

    def _compute_totals(self, items_data, validated):
        """Fill in subtotal / total_amount from line items when caller omits them."""
        line_nets = [i.get('line_total', 0) for i in items_data]
        tax_rate = validated.get('tax_rate_percent')
        if tax_rate is None:
            tax_rate = OrganizationSettings.load().tax_rate_percent
            validated['tax_rate_percent'] = tax_rate
        discount = validated.get('discount')
        if discount is not None:
            snap = snapshot_discount(discount)
            if not validated.get('discount_name'):
                validated['discount_name'] = snap['discount_name']
            if not validated.get('discount_type'):
                validated['discount_type'] = snap['discount_type']
            if not validated.get('discount_value'):
                validated['discount_value'] = snap['discount_value']
        discount_type = validated.get('discount_type') or (discount.discount_type if discount else '')
        discount_value = validated.get('discount_value') or (discount.value if discount else 0)
        discount_base = scoped_discount_base(items_data, discount) if discount is not None else None
        totals = compute_sale_totals(
            line_nets,
            discount_type,
            discount_value,
            tax_rate,
            discount_base=discount_base,
        )
        if not validated.get('subtotal'):
            validated['subtotal'] = totals['subtotal']
        if validated.get('discount_amount') in (None, 0) and totals['discount_amount']:
            validated['discount_amount'] = totals['discount_amount']
        if not validated.get('tax_amount'):
            validated['tax_amount'] = totals['tax_amount']
        if not validated.get('total_amount'):
            validated['total_amount'] = totals['total_amount']

        total = money(validated.get('total_amount'))
        method = validated.get('payment_method', Sale.PaymentMethod.CASH)
        has_explicit_paid = 'amount_paid' in validated and validated.get('amount_paid') is not None
        has_explicit_credit = 'amount_on_credit' in validated and validated.get('amount_on_credit') is not None

        if method == Sale.PaymentMethod.CREDIT and not has_explicit_paid and not has_explicit_credit:
            validated['amount_paid'] = money(0)
            validated['amount_on_credit'] = total
        else:
            paid = money(validated.get('amount_paid') or 0)
            credit = money(validated.get('amount_on_credit') or 0)
            if not has_explicit_credit and has_explicit_paid and paid < total:
                credit = money(total - paid)
                validated['amount_on_credit'] = credit
            elif not has_explicit_paid and credit == 0:
                validated['amount_paid'] = total
            elif not has_explicit_paid and credit > 0:
                validated['amount_paid'] = max(money(0), money(total - credit))

        if money(validated.get('amount_on_credit') or 0) > 0 and not str(validated.get('customer_phone') or '').strip():
            raise serializers.ValidationError({
                'customer_phone': 'A customer phone number is required for credit sales.',
            })
        return validated

    @transaction.atomic
    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if request and getattr(user, 'is_authenticated', False):
            validated_data.setdefault('cashier', user)
            if not validated_data.get('cashier_name'):
                validated_data['cashier_name'] = user.username
        validated_data = self._compute_totals(items_data, validated_data)
        discount = validated_data.get('discount')
        scoped_ids = (
            {str(pk) for pk in discount.variants.values_list('id', flat=True)}
            if discount is not None
            else set()
        )
        sale = Sale.objects.create(**validated_data)
        for item in items_data:
            var = item.get('variant')
            vid = str(getattr(var, 'pk', var) or '')
            if discount is not None and not item.get('discount') and (not scoped_ids or vid in scoped_ids):
                item['discount'] = discount
            SaleItem.objects.create(sale=sale, **item)
        apply_sale_credit(sale)
        deactivate_one_shot(discount)
        return sale

    @transaction.atomic
    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        instance.save()

        if items_data is not None:
            # Replace all items on update (full replace semantics)
            instance.items.all().delete()
            for item in items_data:
                SaleItem.objects.create(sale=instance, **item)

        return instance
