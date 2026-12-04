ALTER TABLE variants ADD COLUMN barcode_source TEXT NOT NULL DEFAULT 'GENERATED';
ALTER TABLE variants ADD COLUMN barcode_status TEXT NOT NULL DEFAULT 'GENERATED';
ALTER TABLE variants ADD COLUMN printed_at TEXT;

UPDATE variants
SET barcode_source = 'GENERATED', barcode_status = 'GENERATED'
WHERE barcode IS NOT NULL AND length(barcode) = 13 AND barcode LIKE '20%';

UPDATE variants
SET barcode_source = 'FILLED', barcode_status = 'FILLED'
WHERE barcode IS NOT NULL AND NOT (length(barcode) = 13 AND barcode LIKE '20%');
