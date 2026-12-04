-- Local tax snapshot, catalog/ad-hoc discounts, and credit sale tracking.

CREATE TABLE IF NOT EXISTS discounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    discount_type TEXT NOT NULL DEFAULT 'PERCENT',
    value TEXT NOT NULL DEFAULT '0.00',
    is_active INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'ADMIN',
    one_shot INTEGER NOT NULL DEFAULT 0,
    store_id TEXT,
    created_by_name TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    variant_ids_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT
);

ALTER TABLE sales ADD COLUMN discount_id TEXT;
ALTER TABLE sales ADD COLUMN discount_name TEXT NOT NULL DEFAULT '';
ALTER TABLE sales ADD COLUMN discount_type TEXT NOT NULL DEFAULT '';
ALTER TABLE sales ADD COLUMN discount_value TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE sales ADD COLUMN tax_rate_percent TEXT NOT NULL DEFAULT '0.000';
ALTER TABLE sales ADD COLUMN amount_paid TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE sales ADD COLUMN amount_on_credit TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE sales ADD COLUMN credit_original_amount TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE sales ADD COLUMN customer_phone TEXT NOT NULL DEFAULT '';

ALTER TABLE sale_items ADD COLUMN discount_id TEXT;

CREATE TABLE IF NOT EXISTS credit_payments (
    id TEXT PRIMARY KEY,
    sale_id TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    amount TEXT NOT NULL,
    cashier_name TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    received_at TEXT NOT NULL,
    sync_status TEXT NOT NULL DEFAULT 'PENDING',
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_credit_payments_sale ON credit_payments(sale_id);

UPDATE sales
SET amount_paid = total_amount
WHERE amount_paid = '0.00' AND amount_on_credit = '0.00';
