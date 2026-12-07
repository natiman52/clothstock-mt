use crate::db::{get_setting, load_settings, log_action, now_iso, set_setting};
use crate::error::{PosError, PosResult};
use crate::models::{
    fmt_money, parse_money, round_money, CartLine, CartSnapshot, CatalogCategory, CatalogProduct,
    CatalogVariant, CreditPaymentRow, DiscountRow, InitStatus, PrintableBarcode, SaleItemRow, SaleRow, SyncStatus,
    TerminalSettings,
};
use crate::onboarding;
use crate::sync;
use crate::{background_sync, DbState};
use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

fn conn<'a>(state: &'a State<'_, DbState>) -> std::sync::MutexGuard<'a, rusqlite::Connection> {
    state.conn.lock().expect("database mutex poisoned")
}
#[tauri::command]
pub fn is_initialized(state: State<DbState>) -> PosResult<InitStatus> {
    let db = conn(&state);
    Ok(InitStatus {
        initialized: crate::db::is_initialized(&db)?,
        store_name: get_setting(&db, "store_name")?,
        username: get_setting(&db, "username")?,
    })
}

#[tauri::command]
pub fn complete_onboarding(
    state: State<DbState>,
    store_code: String,
    username: String,
    password: String,
    password_confirm: String,
) -> PosResult<TerminalSettings> {
    let mut db = conn(&state);
    onboarding::complete_onboarding(
        &mut db,
        &store_code,
        &username,
        &password,
        &password_confirm,
    )
}

#[tauri::command]
pub fn get_settings(state: State<DbState>) -> PosResult<TerminalSettings> {
    let db = conn(&state);
    let mut settings = load_settings(&db)?;
    // Never send the raw token to the renderer.
    settings.auth_token = String::new();
    Ok(settings)
}

#[tauri::command]
pub fn save_settings(
    state: State<DbState>,
    api_url: String,
    store_id: String,
    store_code: String,
    store_name: String,
    cashier_name: String,
    username: String,
    qz_printer_name: Option<String>,
) -> PosResult<TerminalSettings> {
    let db = conn(&state);
    set_setting(&db, "api_url", api_url.trim())?;
    set_setting(&db, "store_id", store_id.trim())?;
    set_setting(&db, "store_code", store_code.trim())?;
    set_setting(&db, "store_name", store_name.trim())?;
    set_setting(&db, "cashier_name", cashier_name.trim())?;
    set_setting(&db, "username", username.trim())?;
    if let Some(printer) = qz_printer_name {
        set_setting(&db, "qz_printer_name", printer.trim())?;
    }
    let mut settings = load_settings(&db)?;
    settings.auth_token.clear();
    Ok(settings)
}

#[tauri::command]
pub fn login_server(
    state: State<DbState>,
    username: String,
    password: String,
) -> PosResult<TerminalSettings> {
    let db = conn(&state);
    let api_url = get_setting(&db, "api_url")?;
    drop(db);

    let token = sync::login(&api_url, &username, &password)?;

    let db = conn(&state);
    set_setting(&db, "username", username.trim())?;
    set_setting(&db, "auth_token", &token)?;
    if get_setting(&db, "cashier_name")?.is_empty() {
        set_setting(&db, "cashier_name", username.trim())?;
    }
    let mut settings = load_settings(&db)?;
    settings.auth_token.clear();
    Ok(settings)
}

#[tauri::command]
pub fn logout_server(state: State<DbState>) -> PosResult<TerminalSettings> {
    let db = conn(&state);
    onboarding::logout_for_store_change(&db)
}

#[tauri::command]
pub fn seed_demo_catalog(_state: State<DbState>) -> PosResult<usize> {
    Ok(0)
}

fn map_variant(row: &rusqlite::Row<'_>) -> rusqlite::Result<CatalogVariant> {
    Ok(CatalogVariant {
        id: row.get(0)?,
        product_id: row.get(1)?,
        product_name: row.get(2)?,
        style_code: row.get(3)?,
        category_name: row.get(4)?,
        sku: row.get(5)?,
        barcode: row.get(6)?,
        size: row.get(7)?,
        color: row.get(8)?,
        price: row.get(9)?,
        cost: row.get(10)?,
        quantity_on_hand: row.get::<_, i64>(11).unwrap_or(0),
        is_active: row.get::<_, i64>(12).unwrap_or(1) == 1,
        barcode_source: String::new(),
        barcode_status: String::new(),
        printed_at: None,
    })
}

const VARIANT_SELECT: &str = "
    SELECT v.id, v.product_id, p.name, p.style_code, p.category_name,
           v.sku, v.barcode, v.size, v.color, v.price, v.cost,
           COALESCE(i.quantity_on_hand, 0), v.is_active
    FROM variants v
    JOIN products p ON p.id = v.product_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN store_inventory i ON i.variant_id = v.id
";
const ACTIVE_CATALOG: &str =
    "v.is_active = 1 AND p.is_active = 1 AND (c.id IS NULL OR c.is_active = 1)";

#[tauri::command]
pub fn lookup_variant(state: State<DbState>, query: String) -> PosResult<Option<CatalogVariant>> {
    let db = conn(&state);
    let q = query.trim();
    if q.is_empty() {
        return Ok(None);
    }
    let sql = format!(
        "{VARIANT_SELECT}
         WHERE {ACTIVE_CATALOG} AND (v.barcode = ?1 OR v.sku = ?1 COLLATE NOCASE)
         LIMIT 1"
    );
    let found = db.query_row(&sql, params![q], map_variant).optional()?;
    Ok(found)
}

#[tauri::command]
pub fn search_catalog(state: State<DbState>, query: String) -> PosResult<Vec<CatalogVariant>> {
    let db = conn(&state);
    let q = query.trim();
    let like = format!("%{}%", q);
    let sql = if q.is_empty() {
        format!("{VARIANT_SELECT} WHERE {ACTIVE_CATALOG} ORDER BY p.name, v.size LIMIT 80")
    } else {
        format!(
            "{VARIANT_SELECT}
             WHERE {ACTIVE_CATALOG} AND (
                v.sku LIKE ?1 COLLATE NOCASE
                OR v.barcode LIKE ?1
                OR p.name LIKE ?1 COLLATE NOCASE
                OR p.style_code LIKE ?1 COLLATE NOCASE
                OR v.size LIKE ?1 COLLATE NOCASE
                OR v.color LIKE ?1 COLLATE NOCASE
             )
             ORDER BY p.name, v.size
             LIMIT 80"
        )
    };
    let mut stmt = db.prepare(&sql)?;
    let rows = if q.is_empty() {
        stmt.query_map([], map_variant)?
    } else {
        stmt.query_map(params![like], map_variant)?
    };
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn browse_products(
    state: State<DbState>,
    query: String,
    offset: i64,
    limit: i64,
) -> PosResult<Vec<CatalogProduct>> {
    let db = conn(&state);
    let pattern = format!("%{}%", query.trim());
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);
    let mut stmt = db.prepare(
        "SELECT p.id, p.name, p.style_code, p.category_name,
                COUNT(DISTINCT v.id), COALESCE(SUM(i.quantity_on_hand), 0), p.is_active
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id
         LEFT JOIN store_inventory i ON i.variant_id = v.id
         WHERE (?1 = '' OR p.name LIKE ?2 COLLATE NOCASE
                OR p.style_code LIKE ?2 COLLATE NOCASE
                OR p.category_name LIKE ?2 COLLATE NOCASE)
         GROUP BY p.id
         ORDER BY p.name COLLATE NOCASE, p.id
         LIMIT ?3 OFFSET ?4",
    )?;
    let rows = stmt.query_map(params![query.trim(), pattern, limit, offset], |row| {
        Ok(CatalogProduct {
            id: row.get(0)?,
            name: row.get(1)?,
            style_code: row.get(2)?,
            category_name: row.get(3)?,
            variant_count: row.get(4)?,
            total_stock: row.get(5)?,
            is_active: row.get::<_, i64>(6)? == 1,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

#[tauri::command]
pub fn browse_variants(
    state: State<DbState>,
    query: String,
    offset: i64,
    limit: i64,
) -> PosResult<Vec<CatalogVariant>> {
    let db = conn(&state);
    let pattern = format!("%{}%", query.trim());
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);
    let sql = format!(
        "{VARIANT_SELECT}
         WHERE (?1 = '' OR v.sku LIKE ?2 COLLATE NOCASE
                OR v.barcode LIKE ?2
                OR p.name LIKE ?2 COLLATE NOCASE
                OR p.style_code LIKE ?2 COLLATE NOCASE
                OR v.size LIKE ?2 COLLATE NOCASE
                OR v.color LIKE ?2 COLLATE NOCASE
                OR p.category_name LIKE ?2 COLLATE NOCASE)
         ORDER BY p.name COLLATE NOCASE, v.sku COLLATE NOCASE
         LIMIT ?3 OFFSET ?4"
    );
    let mut stmt = db.prepare(&sql)?;
    let rows = stmt.query_map(params![query.trim(), pattern, limit, offset], map_variant)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

#[tauri::command]
pub fn browse_categories(
    state: State<DbState>,
    query: String,
    offset: i64,
    limit: i64,
) -> PosResult<Vec<CatalogCategory>> {
    let db = conn(&state);
    let pattern = format!("%{}%", query.trim());
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);
    let mut stmt = db.prepare(
        "SELECT c.id, c.name, c.code, c.description,
                COUNT(DISTINCT p.id), c.is_active
         FROM categories c
         LEFT JOIN products p ON p.category_id = c.id
         WHERE (?1 = '' OR c.name LIKE ?2 COLLATE NOCASE
                OR c.code LIKE ?2 COLLATE NOCASE
                OR c.description LIKE ?2 COLLATE NOCASE)
         GROUP BY c.id
         ORDER BY c.name COLLATE NOCASE, c.id
         LIMIT ?3 OFFSET ?4",
    )?;
    let rows = stmt.query_map(params![query.trim(), pattern, limit, offset], |row| {
        Ok(CatalogCategory {
            id: row.get(0)?,
            name: row.get(1)?,
            code: row.get(2)?,
            description: row.get(3)?,
            product_count: row.get(4)?,
            is_active: row.get::<_, i64>(5)? == 1,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

fn load_discount_by_id(db: &rusqlite::Connection, id: &str) -> PosResult<Option<DiscountRow>> {
    if id.trim().is_empty() {
        return Ok(None);
    }
    let row = db
        .query_row(
            "SELECT id, name, discount_type, value, is_active, source, one_shot,
                    created_by_name, customer_name, customer_phone, variant_ids_json
             FROM discounts WHERE id = ?1",
            params![id],
            |r| {
                let variant_json: String = r.get(10)?;
                let variant_ids: Vec<String> = serde_json::from_str(&variant_json).unwrap_or_default();
                Ok(DiscountRow {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    discount_type: r.get(2)?,
                    value: r.get(3)?,
                    is_active: r.get::<_, i64>(4)? == 1,
                    source: r.get(5)?,
                    one_shot: r.get::<_, i64>(6)? == 1,
                    created_by_name: r.get(7)?,
                    customer_name: r.get(8)?,
                    customer_phone: r.get(9)?,
                    variant_ids,
                })
            },
        )
        .optional()?;
    Ok(row)
}

fn compute_discount_for_lines(items: &[CartLine], discount: &DiscountRow) -> f64 {
    let eligible_base: f64 = if discount.variant_ids.is_empty() {
        items.iter().map(|i| parse_money(&i.line_total)).sum()
    } else {
        items
            .iter()
            .filter(|i| discount.variant_ids.iter().any(|vid| vid == &i.variant_id))
            .map(|i| parse_money(&i.line_total))
            .sum()
    };
    let eligible_base = round_money(eligible_base);
    let val = parse_money(&discount.value);
    if eligible_base <= 0.0 || val <= 0.0 {
        return 0.0;
    }
    let raw = if discount.discount_type.eq_ignore_ascii_case("PERCENT") {
        round_money(eligible_base * val.min(100.0) / 100.0)
    } else {
        round_money(val)
    };
    raw.min(eligible_base)
}

fn load_cart(db: &rusqlite::Connection) -> PosResult<CartSnapshot> {
    let mut stmt = db.prepare(
        "SELECT c.variant_id, p.name, v.sku, v.barcode, v.size, v.color,
                c.quantity, c.unit_price, c.discount_amount,
                COALESCE(i.quantity_on_hand, 0)
         FROM cart_items c
         JOIN variants v ON v.id = c.variant_id
         JOIN products p ON p.id = v.product_id
         LEFT JOIN store_inventory i ON i.variant_id = v.id
         ORDER BY p.name",
    )?;
    let rows = stmt.query_map([], |row| {
        let quantity: i64 = row.get(6)?;
        let unit_price: String = row.get(7)?;
        let discount: String = row.get(8)?;
        let line = parse_money(&unit_price) * quantity as f64 - parse_money(&discount);
        Ok(CartLine {
            variant_id: row.get(0)?,
            product_name: row.get(1)?,
            sku: row.get(2)?,
            barcode: row.get(3)?,
            size: row.get(4)?,
            color: row.get(5)?,
            quantity,
            unit_price,
            discount_amount: discount,
            line_total: fmt_money(line),
            quantity_on_hand: row.get(9)?,
        })
    })?;

    let mut items = Vec::new();
    for row in rows {
        items.push(row?);
    }
    let item_count = items.iter().map(|i| i.quantity).sum();
    let subtotal = round_money(items.iter().map(|i| parse_money(&i.line_total)).sum::<f64>());

    let active_discount_id = get_setting(db, "active_discount_id")?;
    let applied_discount = match load_discount_by_id(db, &active_discount_id)? {
        Some(d) if d.is_active => Some(d),
        _ => None,
    };
    let discount_amount = match applied_discount.as_ref() {
        Some(d) => compute_discount_for_lines(&items, d),
        None => 0.0,
    };

    let tax_rate_str = {
        let raw = get_setting(db, "tax_rate_percent")?;
        if raw.trim().is_empty() { "0".to_string() } else { raw }
    };
    let tax_rate = parse_money(&tax_rate_str).max(0.0);
    let taxable = round_money((subtotal - discount_amount).max(0.0));
    let tax_amount = round_money(taxable * tax_rate / 100.0);
    let total_amount = round_money(taxable + tax_amount);

    Ok(CartSnapshot {
        items,
        item_count,
        subtotal: fmt_money(subtotal),
        discount_amount: fmt_money(discount_amount),
        tax_rate_percent: tax_rate_str,
        tax_amount: fmt_money(tax_amount),
        total_amount: fmt_money(total_amount),
        discount_id: applied_discount.as_ref().map(|d| d.id.clone()),
        discount_name: applied_discount.as_ref().map(|d| d.name.clone()).unwrap_or_default(),
        discount_type: applied_discount.as_ref().map(|d| d.discount_type.clone()).unwrap_or_default(),
        discount_value: applied_discount.as_ref().map(|d| d.value.clone()).unwrap_or_else(|| "0.00".into()),
        is_discounted: discount_amount > 0.0 || applied_discount.is_some(),
        applied_discount,
    })
}

#[tauri::command]
pub fn get_cart(state: State<DbState>) -> PosResult<CartSnapshot> {
    let db = conn(&state);
    load_cart(&db)
}

#[tauri::command]
pub fn cart_add(
    state: State<DbState>,
    variant_id: String,
    quantity: i64,
) -> PosResult<CartSnapshot> {
    if quantity <= 0 {
        return Err(PosError::msg("Quantity must be greater than zero."));
    }
    let db = conn(&state);
    let variant = db
        .query_row(
            &format!("{VARIANT_SELECT} WHERE v.id = ?1"),
            params![variant_id],
            map_variant,
        )
        .optional()?
        .ok_or_else(|| PosError::msg("SKU not found in local catalog."))?;

    if !variant.is_active {
        return Err(PosError::msg("This SKU is inactive and cannot be sold."));
    }
    let product_active: i64 = db
        .query_row(
            "SELECT COALESCE(is_active, 1) FROM products WHERE id = ?1",
            params![variant.product_id],
            |row| row.get(0),
        )
        .unwrap_or(1);
    if product_active != 1 {
        return Err(PosError::msg(
            "This product is deactivated and cannot be sold.",
        ));
    }

    let already: i64 = db
        .query_row(
            "SELECT COALESCE(SUM(quantity), 0) FROM cart_items WHERE variant_id = ?1",
            params![variant_id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let next_qty = already + quantity;
    if next_qty > variant.quantity_on_hand {
        return Err(PosError::msg(format!(
            "Out of stock: {} has {} on hand, cart would need {}.",
            variant.sku, variant.quantity_on_hand, next_qty
        )));
    }

    db.execute(
        "INSERT INTO cart_items (variant_id, quantity, unit_price, discount_amount)
         VALUES (?1, ?2, ?3, '0.00')
         ON CONFLICT(variant_id) DO UPDATE SET quantity = cart_items.quantity + excluded.quantity",
        params![variant_id, quantity, variant.price],
    )?;
    let _ = log_action(
        &db,
        "CART_ADD",
        &serde_json::json!({
            "variant_id": variant_id,
            "sku": variant.sku,
            "quantity": quantity,
        }),
    );
    load_cart(&db)
}

fn restore_cart_items(
    db: &rusqlite::Connection,
    items: &[CartLine],
    discount_id: &str,
) -> PosResult<()> {
    db.execute("DELETE FROM cart_items", [])?;
    for line in items {
        db.execute(
            "INSERT INTO cart_items (variant_id, quantity, unit_price, discount_amount)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                line.variant_id,
                line.quantity,
                line.unit_price,
                line.discount_amount
            ],
        )?;
    }
    set_setting(db, "active_discount_id", discount_id)?;
    Ok(())
}

#[tauri::command]
pub fn quick_sale(state: State<DbState>, query: String) -> PosResult<SaleRow> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Err(PosError::msg("Scan a barcode or SKU."));
    }

    let saved_items;
    let saved_discount;
    {
        let db = conn(&state);
        let sql = format!(
            "{VARIANT_SELECT}
             WHERE {ACTIVE_CATALOG} AND (v.barcode = ?1 OR v.sku = ?1 COLLATE NOCASE)
             LIMIT 1"
        );
        let variant = db
            .query_row(&sql, params![q], map_variant)
            .optional()?
            .ok_or_else(|| PosError::msg(format!("No SKU or barcode matched “{q}”.")))?;

        if !variant.is_active {
            return Err(PosError::msg("This SKU is inactive and cannot be sold."));
        }
        let product_active: i64 = db
            .query_row(
                "SELECT COALESCE(is_active, 1) FROM products WHERE id = ?1",
                params![variant.product_id],
                |row| row.get(0),
            )
            .unwrap_or(1);
        if product_active != 1 {
            return Err(PosError::msg(
                "This product is deactivated and cannot be sold.",
            ));
        }
        if variant.quantity_on_hand < 1 {
            return Err(PosError::msg(format!(
                "Out of stock: {} has 0 on hand.",
                variant.sku
            )));
        }

        let saved = load_cart(&db)?;
        saved_items = saved.items;
        saved_discount = get_setting(&db, "active_discount_id")?;
        db.execute("DELETE FROM cart_items", [])?;
        set_setting(&db, "active_discount_id", "")?;
        db.execute(
            "INSERT INTO cart_items (variant_id, quantity, unit_price, discount_amount)
             VALUES (?1, 1, ?2, '0.00')",
            params![variant.id, variant.price],
        )?;
    }

    let result = checkout(
        state.clone(),
        "CASH".into(),
        String::new(),
        None,
        String::new(),
        None,
        "Direct sale".into(),
    );
    {
        let db = conn(&state);
        if let Err(err) = restore_cart_items(&db, &saved_items, &saved_discount) {
            let _ = log_action(
                &db,
                "QUICK_SALE_CART_RESTORE",
                &serde_json::json!({ "error": err.to_string() }),
            );
        }
    }
    result
}

#[tauri::command]
pub fn cart_update_qty(
    state: State<DbState>,
    variant_id: String,
    quantity: i64,
) -> PosResult<CartSnapshot> {
    let db = conn(&state);
    if quantity <= 0 {
        db.execute(
            "DELETE FROM cart_items WHERE variant_id = ?1",
            params![variant_id],
        )?;
        return load_cart(&db);
    }
    let on_hand: i64 = db
        .query_row(
            "SELECT COALESCE(quantity_on_hand, 0) FROM store_inventory WHERE variant_id = ?1",
            params![variant_id],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or(0);
    if quantity > on_hand {
        return Err(PosError::msg(format!(
            "Out of stock: only {on_hand} units available for this SKU."
        )));
    }
    let updated = db.execute(
        "UPDATE cart_items SET quantity = ?1 WHERE variant_id = ?2",
        params![quantity, variant_id],
    )?;
    if updated == 0 {
        return Err(PosError::msg("That line is not in the cart."));
    }
    load_cart(&db)
}

#[tauri::command]
pub fn cart_remove(state: State<DbState>, variant_id: String) -> PosResult<CartSnapshot> {
    let db = conn(&state);
    db.execute(
        "DELETE FROM cart_items WHERE variant_id = ?1",
        params![variant_id],
    )?;
    load_cart(&db)
}

#[tauri::command]
pub fn cart_clear(state: State<DbState>) -> PosResult<CartSnapshot> {
    let db = conn(&state);
    db.execute("DELETE FROM cart_items", [])?;
    set_setting(&db, "active_discount_id", "")?;
    load_cart(&db)
}

#[tauri::command]
pub fn list_discounts(state: State<DbState>) -> PosResult<Vec<DiscountRow>> {
    let db = conn(&state);
    let mut stmt = db.prepare(
        "SELECT id, name, discount_type, value, is_active, source, one_shot,
                created_by_name, customer_name, customer_phone, variant_ids_json
         FROM discounts
         WHERE is_active = 1
         ORDER BY rowid DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        let variant_json: String = r.get(10)?;
        let variant_ids: Vec<String> = serde_json::from_str(&variant_json).unwrap_or_default();
        Ok(DiscountRow {
            id: r.get(0)?,
            name: r.get(1)?,
            discount_type: r.get(2)?,
            value: r.get(3)?,
            is_active: r.get::<_, i64>(4)? == 1,
            source: r.get(5)?,
            one_shot: r.get::<_, i64>(6)? == 1,
            created_by_name: r.get(7)?,
            customer_name: r.get(8)?,
            customer_phone: r.get(9)?,
            variant_ids,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn cart_apply_discount(
    state: State<DbState>,
    discount_id: Option<String>,
) -> PosResult<CartSnapshot> {
    let db = conn(&state);
    match discount_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        None => {
            set_setting(&db, "active_discount_id", "")?;
        }
        Some(id) => {
            let discount = load_discount_by_id(&db, id)?
                .ok_or_else(|| PosError::msg("Discount not found on this terminal."))?;
            if !discount.is_active {
                return Err(PosError::msg("That discount is no longer active."));
            }
            set_setting(&db, "active_discount_id", &discount.id)?;
        }
    }
    load_cart(&db)
}

#[tauri::command]
pub fn cart_create_adhoc_discount(
    state: State<DbState>,
    name: String,
    discount_type: String,
    value: String,
    one_shot: bool,
    variant_ids: Vec<String>,
    customer_name: Option<String>,
    customer_phone: Option<String>,
) -> PosResult<CartSnapshot> {
    let clean_name = name.trim().to_string();
    if clean_name.is_empty() {
        return Err(PosError::msg("Discount name is required."));
    }
    let kind = discount_type.trim().to_uppercase();
    if !matches!(kind.as_str(), "PERCENT" | "AMOUNT") {
        return Err(PosError::msg("Discount type must be PERCENT or AMOUNT."));
    }
    let num_val = parse_money(&value);
    if num_val <= 0.0 {
        return Err(PosError::msg("Discount value must be greater than zero."));
    }
    if kind == "PERCENT" && num_val > 100.0 {
        return Err(PosError::msg("Percentage discount cannot exceed 100%."));
    }

    let db = conn(&state);
    let username = get_setting(&db, "username")?;
    let cashier_name = get_setting(&db, "cashier_name")?;
    let creator = if !username.is_empty() { username } else { cashier_name };
    let discount_id = Uuid::new_v4().to_string();
    let variant_ids_json = serde_json::to_string(&variant_ids).unwrap_or_else(|_| "[]".into());
    let now = now_iso();

    db.execute(
        "INSERT INTO discounts (
            id, name, discount_type, value, is_active, source, one_shot,
            store_id, created_by_name, customer_name, customer_phone, variant_ids_json, updated_at
         ) VALUES (?1, ?2, ?3, ?4, 1, 'POS_ADHOC', ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            discount_id,
            clean_name,
            kind,
            fmt_money(num_val),
            if one_shot { 1 } else { 0 },
            get_setting(&db, "store_id")?,
            creator,
            customer_name.unwrap_or_default().trim(),
            customer_phone.unwrap_or_default().trim(),
            variant_ids_json,
            now,
        ],
    )?;
    set_setting(&db, "active_discount_id", &discount_id)?;
    let _ = log_action(
        &db,
        "CREATE_ADHOC_DISCOUNT",
        &serde_json::json!({
            "discount_id": discount_id,
            "name": clean_name,
            "discount_type": kind,
            "value": fmt_money(num_val),
            "created_by_name": creator,
            "variant_ids": variant_ids,
        }),
    );
    load_cart(&db)
}

#[tauri::command]
pub fn checkout(
    state: State<DbState>,
    payment_method: String,
    amount_tendered: String,
    amount_paid: Option<String>,
    customer_name: String,
    customer_phone: Option<String>,
    notes: String,
) -> PosResult<SaleRow> {
    let method = payment_method.to_uppercase();
    if !["CASH", "CARD", "MOBILE", "CREDIT", "MIXED", "OTHER"].contains(&method.as_str()) {
        return Err(PosError::msg("Unsupported payment method."));
    }

    let db = conn(&state);
    let cart = load_cart(&db)?;
    if cart.items.is_empty() {
        return Err(PosError::msg(
            "Cart is empty. Scan or add a SKU before checkout.",
        ));
    }

    let total = parse_money(&cart.total_amount);
    let mut paid = match amount_paid.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(raw) => round_money(parse_money(raw).max(0.0)),
        None => {
            if method == "CREDIT" {
                0.0
            } else {
                total
            }
        }
    };
    if paid > total + 0.001 {
        paid = total;
    }
    let on_credit = round_money((total - paid).max(0.0));
    let clean_phone = customer_phone.unwrap_or_default().trim().to_string();
    if on_credit > 0.001 && clean_phone.is_empty() {
        return Err(PosError::msg(
            "A customer phone number is required for credit sales.",
        ));
    }

    let tendered = if amount_tendered.trim().is_empty() {
        paid
    } else {
        parse_money(&amount_tendered)
    };
    if matches!(method.as_str(), "CASH") && tendered + 0.001 < paid {
        return Err(PosError::msg(format!(
            "Payment failed: tendered {} is less than amount due now {}.",
            fmt_money(tendered),
            fmt_money(paid)
        )));
    }
    if method == "MIXED" && on_credit <= 0.001 && tendered + 0.001 < paid {
        return Err(PosError::msg(format!(
            "Payment failed: tendered {} is less than total {}.",
            fmt_money(tendered),
            fmt_money(paid)
        )));
    }

    let tx = db.unchecked_transaction()?;
    for line in &cart.items {
        let on_hand: i64 = tx
            .query_row(
                "SELECT COALESCE(quantity_on_hand, 0) FROM store_inventory WHERE variant_id = ?1",
                params![line.variant_id],
                |row| row.get(0),
            )
            .optional()?
            .unwrap_or(0);
        if line.quantity > on_hand {
            return Err(PosError::msg(format!(
                "Out of stock at checkout: {} (need {}, have {}).",
                line.sku, line.quantity, on_hand
            )));
        }
    }

    let sale_id = Uuid::new_v4().to_string();
    let store_code = get_setting(&tx, "store_code")?;
    let prefix = if store_code.is_empty() {
        "POS".to_string()
    } else {
        store_code.clone()
    };
    let day = chrono::Local::now().format("%Y%m%d").to_string();
    let today_count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM sales WHERE receipt_number LIKE ?1",
        params![format!("{prefix}-{day}-%")],
        |row| row.get(0),
    )?;
    let receipt = format!("{prefix}-{day}-{:04}", today_count + 1);
    let sold_at = now_iso();
    let cashier = get_setting(&tx, "cashier_name")?;
    let username = get_setting(&tx, "username")?;
    let cashier_user_id: Option<i64> = if !username.is_empty() {
        tx.query_row(
            "SELECT id FROM staff_users WHERE username = ?1 COLLATE NOCASE LIMIT 1",
            params![username],
            |r| r.get(0),
        )
        .optional()?
    } else {
        None
    };
    let change_due = (tendered - paid).max(0.0);

    tx.execute(
        "INSERT INTO sales (
            id, receipt_number, sold_at, payment_method, status,
            subtotal, discount_id, discount_name, discount_type, discount_value, discount_amount,
            tax_rate_percent, tax_amount, total_amount,
            amount_tendered, change_due, amount_paid, amount_on_credit, credit_original_amount,
            cashier_name, customer_name, customer_phone, notes, sync_status, created_at
         ) VALUES (
            ?1, ?2, ?3, ?4, 'COMPLETED',
            ?5, ?6, ?7, ?8, ?9, ?10,
            ?11, ?12, ?13,
            ?14, ?15, ?16, ?17, ?18,
            ?19, ?20, ?21, ?22, 'PENDING', ?3
         )",
        params![
            sale_id,
            receipt,
            sold_at,
            method,
            cart.subtotal,
            cart.discount_id,
            cart.discount_name,
            cart.discount_type,
            cart.discount_value,
            cart.discount_amount,
            cart.tax_rate_percent,
            cart.tax_amount,
            cart.total_amount,
            fmt_money(tendered),
            fmt_money(change_due),
            fmt_money(paid),
            fmt_money(on_credit),
            fmt_money(on_credit),
            cashier,
            customer_name.trim(),
            clean_phone,
            notes.trim(),
        ],
    )?;

    tx.execute(
        "INSERT INTO payments (sale_id, method, amount) VALUES (?1, ?2, ?3)",
        params![sale_id, method, fmt_money(paid)],
    )?;

    if !customer_name.trim().is_empty() || !clean_phone.is_empty() {
        tx.execute(
            "INSERT INTO customers (name, phone, created_at) VALUES (?1, ?2, datetime('now'))",
            params![customer_name.trim(), clean_phone],
        )?;
    }

    let mut sync_items = Vec::new();
    let mut sale_record_items = Vec::new();
    for line in &cart.items {
        let cost: String = tx.query_row(
            "SELECT cost FROM variants WHERE id = ?1",
            params![line.variant_id],
            |row| row.get(0),
        )?;
        let item_discount_id = cart.applied_discount.as_ref().and_then(|d| {
            if d.variant_ids.is_empty() || d.variant_ids.iter().any(|vid| vid == &line.variant_id) {
                Some(d.id.clone())
            } else {
                None
            }
        });
        tx.execute(
            "INSERT INTO sale_items (
                sale_id, variant_id, sku, product_name, size, color,
                quantity, unit_price, unit_cost, discount_id, discount_amount, line_total
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                sale_id,
                line.variant_id,
                line.sku,
                line.product_name,
                line.size,
                line.color,
                line.quantity,
                line.unit_price,
                cost,
                item_discount_id,
                line.discount_amount,
                line.line_total,
            ],
        )?;
        tx.execute(
            "INSERT INTO store_inventory (variant_id, quantity_on_hand, updated_at)
             VALUES (?1, 0, datetime('now'))
             ON CONFLICT(variant_id) DO UPDATE SET
                quantity_on_hand = quantity_on_hand - ?2,
                updated_at = datetime('now')",
            params![line.variant_id, line.quantity],
        )?;
        sync_items.push(serde_json::json!({
            "variant_id": line.variant_id,
            "sku": line.sku,
            "quantity": line.quantity,
            "unit_price": line.unit_price,
            "unit_cost": cost,
            "reason": "SALE",
        }));
        sale_record_items.push(serde_json::json!({
            "variant": line.variant_id,
            "quantity": line.quantity,
            "unit_price": line.unit_price,
            "unit_cost": cost,
            "discount_amount": line.discount_amount,
            "line_total": line.line_total,
        }));
    }

    if let Some(ref d) = cart.applied_discount {
        if d.one_shot {
            tx.execute("UPDATE discounts SET is_active = 0 WHERE id = ?1", params![d.id])?;
        }
    }

    let event_id = Uuid::new_v4().to_string();
    let store_id = get_setting(&tx, "store_id")?;
    let store_ref =
        if crate::sync::is_storage_token(&store_id) && crate::sync::is_storage_token(&store_code) {
            "storage".to_string()
        } else if !store_code.is_empty() {
            store_code.clone()
        } else if store_id.is_empty() {
            "storage".to_string()
        } else {
            store_id.clone()
        };

    let inline_discount = cart.applied_discount.as_ref().map(|d| {
        serde_json::json!({
            "id": d.id,
            "name": d.name,
            "discount_type": d.discount_type,
            "value": d.value,
            "source": d.source,
            "one_shot": d.one_shot,
            "is_active": !d.one_shot && d.is_active,
            "created_by_id": cashier_user_id,
            "created_by_username": if !username.is_empty() { username.clone() } else { d.created_by_name.clone() },
            "customer_name": if !d.customer_name.is_empty() { d.customer_name.clone() } else { customer_name.trim().to_string() },
            "customer_phone": if !d.customer_phone.is_empty() { d.customer_phone.clone() } else { clean_phone.clone() },
            "variant_ids": d.variant_ids,
        })
    });

    let mut sale_record = serde_json::json!({
        "id": sale_id,
        "store": store_ref,
        "receipt_number": receipt,
        "sold_at": sold_at,
        "payment_method": method,
        "status": "COMPLETED",
        "subtotal": cart.subtotal,
        "discount_id": cart.discount_id,
        "discount_name": cart.discount_name,
        "discount_type": cart.discount_type,
        "discount_value": cart.discount_value,
        "discount_amount": cart.discount_amount,
        "tax_rate_percent": cart.tax_rate_percent,
        "tax_amount": cart.tax_amount,
        "total_amount": cart.total_amount,
        "amount_paid": fmt_money(paid),
        "amount_on_credit": fmt_money(on_credit),
        "cashier_user_id": cashier_user_id,
        "cashier_username": username,
        "cashier_name": cashier,
        "customer_name": customer_name.trim(),
        "customer_phone": clean_phone,
        "notes": notes.trim(),
        "items": sale_record_items,
    });
    if let Some(d_obj) = inline_discount {
        sale_record["discount"] = d_obj;
    }

    let payload = serde_json::json!({
        "timestamp": sold_at,
        "sale_id": sale_id,
        "receipt_number": receipt,
        "payment_method": method,
        "customer_name": customer_name.trim(),
        "customer_phone": clean_phone,
        "cashier_name": cashier,
        "subtotal": cart.subtotal,
        "discount_amount": cart.discount_amount,
        "tax_amount": cart.tax_amount,
        "total_amount": cart.total_amount,
        "amount_paid": fmt_money(paid),
        "amount_on_credit": fmt_money(on_credit),
        "store_id": store_ref,
        "items": sync_items,
        "sale_record": sale_record,
    });
    tx.execute(
        "INSERT INTO pending_sync_events (event_id, event_type, payload_json, status, created_at)
         VALUES (?1, 'SALE', ?2, 'PENDING', datetime('now'))",
        params![event_id, payload.to_string()],
    )?;
    tx.execute("DELETE FROM cart_items", [])?;
    set_setting(&tx, "active_discount_id", "")?;
    tx.commit()?;

    let _ = log_action(
        &db,
        "CHECKOUT",
        &serde_json::json!({
            "sale_id": sale_id,
            "receipt_number": receipt,
            "total_amount": cart.total_amount,
            "amount_paid": fmt_money(paid),
            "amount_on_credit": fmt_money(on_credit),
            "payment_method": method,
        }),
    );
    get_sale_by_id(&db, &sale_id)
}

#[tauri::command]
pub fn record_credit_payment(
    state: State<DbState>,
    sale_id: String,
    amount: String,
    notes: Option<String>,
) -> PosResult<SaleRow> {
    let pay_amt = round_money(parse_money(&amount));
    if pay_amt <= 0.0 {
        return Err(PosError::msg("Credit payment must be greater than zero."));
    }
    let db = conn(&state);
    let tx = db.unchecked_transaction()?;
    let (outstanding_str, paid_str, phone): (String, String, String) = tx
        .query_row(
            "SELECT amount_on_credit, amount_paid, customer_phone FROM sales WHERE id = ?1",
            params![sale_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| PosError::msg("Sale not found on this terminal."))?;

    let outstanding = parse_money(&outstanding_str);
    if pay_amt > outstanding + 0.001 {
        return Err(PosError::msg(format!(
            "Payment {} exceeds remaining credit balance {}.",
            fmt_money(pay_amt),
            fmt_money(outstanding)
        )));
    }
    let next_credit = round_money((outstanding - pay_amt).max(0.0));
    let next_paid = round_money(parse_money(&paid_str) + pay_amt);

    let cashier = get_setting(&tx, "cashier_name")?;
    let username = get_setting(&tx, "username")?;
    let received_by_id: Option<i64> = if !username.is_empty() {
        tx.query_row(
            "SELECT id FROM staff_users WHERE username = ?1 COLLATE NOCASE LIMIT 1",
            params![username],
            |r| r.get(0),
        )
        .optional()?
    } else {
        None
    };

    let payment_id = Uuid::new_v4().to_string();
    let received_at = now_iso();
    let clean_notes = notes.unwrap_or_default().trim().to_string();

    tx.execute(
        "UPDATE sales SET amount_on_credit = ?1, amount_paid = ?2 WHERE id = ?3",
        params![fmt_money(next_credit), fmt_money(next_paid), sale_id],
    )?;
    tx.execute(
        "INSERT INTO credit_payments (id, sale_id, customer_phone, amount, cashier_name, notes, received_at, sync_status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'PENDING')",
        params![
            payment_id,
            sale_id,
            phone,
            fmt_money(pay_amt),
            cashier,
            clean_notes,
            received_at,
        ],
    )?;

    let event_id = Uuid::new_v4().to_string();
    let store_id = get_setting(&tx, "store_id")?;
    let store_code = get_setting(&tx, "store_code")?;
    let store_ref =
        if crate::sync::is_storage_token(&store_id) && crate::sync::is_storage_token(&store_code) {
            "storage".to_string()
        } else if !store_code.is_empty() {
            store_code
        } else {
            store_id
        };

    let payload = serde_json::json!({
        "id": payment_id,
        "sale_id": sale_id,
        "customer_phone": phone,
        "amount": fmt_money(pay_amt),
        "received_by_id": received_by_id,
        "received_by_username": username,
        "cashier_name": cashier,
        "notes": clean_notes,
        "received_at": received_at,
        "store_id": store_ref,
    });
    tx.execute(
        "INSERT INTO pending_sync_events (event_id, event_type, payload_json, status, created_at)
         VALUES (?1, 'CREDIT_PAYMENT', ?2, 'PENDING', datetime('now'))",
        params![event_id, payload.to_string()],
    )?;
    tx.commit()?;
    get_sale_by_id(&db, &sale_id)
}

fn load_credit_payments(db: &rusqlite::Connection, sale_id: &str) -> PosResult<Vec<CreditPaymentRow>> {
    let mut stmt = db.prepare(
        "SELECT id, sale_id, customer_phone, amount, cashier_name, notes, received_at, sync_status
         FROM credit_payments WHERE sale_id = ?1 ORDER BY received_at DESC",
    )?;
    let rows = stmt.query_map(params![sale_id], |r| {
        Ok(CreditPaymentRow {
            id: r.get(0)?,
            sale_id: r.get(1)?,
            customer_phone: r.get(2)?,
            amount: r.get(3)?,
            cashier_name: r.get(4)?,
            notes: r.get(5)?,
            received_at: r.get(6)?,
            sync_status: r.get(7)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn get_sale_by_id(db: &rusqlite::Connection, sale_id: &str) -> PosResult<SaleRow> {
    let mut sale = db.query_row(
        "SELECT id, receipt_number, sold_at, payment_method, status, subtotal,
                discount_id, discount_name, discount_type, discount_value, discount_amount,
                tax_rate_percent, tax_amount, total_amount,
                amount_tendered, change_due, amount_paid, amount_on_credit, credit_original_amount,
                cashier_name, customer_name, customer_phone, notes, sync_status
         FROM sales WHERE id = ?1",
        params![sale_id],
        map_sale_header,
    )?;
    sale.items = load_sale_items(db, sale_id)?;
    sale.credit_payments = load_credit_payments(db, sale_id)?;
    sale.item_count = sale.items.iter().map(|i| i.quantity).sum();
    Ok(sale)
}

fn map_sale_header(row: &rusqlite::Row<'_>) -> rusqlite::Result<SaleRow> {
    Ok(SaleRow {
        id: row.get(0)?,
        receipt_number: row.get(1)?,
        sold_at: row.get(2)?,
        payment_method: row.get(3)?,
        status: row.get(4)?,
        subtotal: row.get(5)?,
        discount_id: row.get(6)?,
        discount_name: row.get(7)?,
        discount_type: row.get(8)?,
        discount_value: row.get(9)?,
        discount_amount: row.get(10)?,
        tax_rate_percent: row.get(11)?,
        tax_amount: row.get(12)?,
        total_amount: row.get(13)?,
        amount_tendered: row.get(14)?,
        change_due: row.get(15)?,
        amount_paid: row.get(16)?,
        amount_on_credit: row.get(17)?,
        credit_original_amount: row.get(18)?,
        cashier_name: row.get(19)?,
        customer_name: row.get(20)?,
        customer_phone: row.get(21)?,
        notes: row.get(22)?,
        sync_status: row.get(23)?,
        item_count: 0,
        items: Vec::new(),
        credit_payments: Vec::new(),
    })
}

fn load_sale_items(db: &rusqlite::Connection, sale_id: &str) -> PosResult<Vec<SaleItemRow>> {
    let mut stmt = db.prepare(
        "SELECT id, sale_id, variant_id, sku, product_name, size, color,
                quantity, unit_price, unit_cost, discount_amount, line_total
         FROM sale_items WHERE sale_id = ?1 ORDER BY id",
    )?;
    let rows = stmt.query_map(params![sale_id], |row| {
        Ok(SaleItemRow {
            id: row.get(0)?,
            sale_id: row.get(1)?,
            variant_id: row.get(2)?,
            sku: row.get(3)?,
            product_name: row.get(4)?,
            size: row.get(5)?,
            color: row.get(6)?,
            quantity: row.get(7)?,
            unit_price: row.get(8)?,
            unit_cost: row.get(9)?,
            discount_amount: row.get(10)?,
            line_total: row.get(11)?,
        })
    })?;
    let mut items = Vec::new();
    for row in rows {
        items.push(row?);
    }
    Ok(items)
}

#[tauri::command]
pub fn list_sales(state: State<DbState>) -> PosResult<Vec<SaleRow>> {
    let db = conn(&state);
    let mut stmt = db.prepare(
        "SELECT id, receipt_number, sold_at, payment_method, status, subtotal,
                discount_id, discount_name, discount_type, discount_value, discount_amount,
                tax_rate_percent, tax_amount, total_amount,
                amount_tendered, change_due, amount_paid, amount_on_credit, credit_original_amount,
                cashier_name, customer_name, customer_phone, notes, sync_status
         FROM sales ORDER BY sold_at DESC LIMIT 100",
    )?;
    let rows = stmt.query_map([], map_sale_header)?;
    let mut sales = Vec::new();
    for row in rows {
        let mut sale = row?;
        sale.items = load_sale_items(&db, &sale.id)?;
        sale.credit_payments = load_credit_payments(&db, &sale.id)?;
        sale.item_count = sale.items.iter().map(|i| i.quantity).sum();
        sales.push(sale);
    }
    Ok(sales)
}

#[tauri::command]
pub fn get_sale(state: State<DbState>, sale_id: String) -> PosResult<SaleRow> {
    let db = conn(&state);
    get_sale_by_id(&db, &sale_id)
}

#[tauri::command]
pub fn list_generated_barcodes(state: State<DbState>) -> PosResult<Vec<PrintableBarcode>> {
    let db = conn(&state);
    let mut stmt = db.prepare(
        "SELECT v.id, p.name, v.sku, v.barcode, v.size, v.color, v.price
         FROM variants v
         JOIN products p ON p.id = v.product_id
         WHERE v.barcode_source = 'GENERATED'
           AND v.barcode_status = 'GENERATED'
           AND v.barcode IS NOT NULL
           AND trim(v.barcode) != ''
         ORDER BY p.name, v.sku",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(PrintableBarcode {
            id: row.get(0)?,
            product_name: row.get(1)?,
            sku: row.get(2)?,
            barcode: row.get(3)?,
            size: row.get(4)?,
            color: row.get(5)?,
            price: row.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn confirm_barcodes_printed(state: State<DbState>, variant_ids: Vec<String>) -> PosResult<i64> {
    if variant_ids.is_empty() {
        return Err(PosError::msg("Select generated barcodes to confirm."));
    }
    let db = conn(&state);
    let printed_at = now_iso();
    let mut changed: Vec<String> = Vec::new();
    for id in &variant_ids {
        let updated = db.execute(
            "UPDATE variants
             SET barcode_status = 'PRINTED', printed_at = ?2
             WHERE id = ?1 AND barcode_source = 'GENERATED' AND barcode_status = 'GENERATED'",
            params![id, printed_at],
        )?;
        if updated > 0 {
            changed.push(id.clone());
        }
    }
    if changed.is_empty() {
        return Ok(0);
    }
    let event_id = Uuid::new_v4().to_string();
    let payload = serde_json::json!({
        "variant_ids": changed,
        "printed_at": printed_at,
    });
    db.execute(
        "INSERT INTO pending_sync_events (event_id, event_type, payload_json, status, created_at)
         VALUES (?1, 'BARCODE_PRINTED', ?2, 'PENDING', datetime('now'))",
        params![event_id, payload.to_string()],
    )?;
    Ok(changed.len() as i64)
}

#[tauri::command]
pub fn qz_certificate(state: State<DbState>) -> PosResult<String> {
    let db = conn(&state);
    let api_url = get_setting(&db, "api_url")?;
    let token = get_setting(&db, "auth_token")?;
    drop(db);
    sync::qz_certificate(&api_url, &token)
}

#[tauri::command]
pub fn qz_sign(state: State<DbState>, request: String) -> PosResult<String> {
    let db = conn(&state);
    let api_url = get_setting(&db, "api_url")?;
    let token = get_setting(&db, "auth_token")?;
    drop(db);
    sync::qz_sign(&api_url, &token, &request)
}

#[tauri::command]
pub fn install_qz_certificate(state: State<DbState>) -> PosResult<String> {
    let db = conn(&state);
    let api_url = get_setting(&db, "api_url")?;
    let token = get_setting(&db, "auth_token")?;
    drop(db);
    let certificate = sync::qz_certificate(&api_url, &token)?;
    crate::qz_install::install_certificate(&certificate)
}

#[tauri::command]
pub fn get_sync_status(
    state: State<DbState>,
    runtime: State<background_sync::SyncRuntime>,
) -> PosResult<SyncStatus> {
    let db = conn(&state);
    let pending_sales: i64 = db.query_row(
        "SELECT COUNT(*) FROM pending_sync_events WHERE status IN ('PENDING', 'EXPORTED')",
        [],
        |row| row.get(0),
    )?;
    let last_error = get_setting(&db, "last_sync_error")?;
    let last_synced = get_setting(&db, "last_synced_at")?;
    Ok(SyncStatus {
        pending_events: pending_sales,
        last_applied_seq: get_setting(&db, "last_applied_seq")?.parse().unwrap_or(0),
        last_error: if last_error.is_empty() {
            None
        } else {
            Some(last_error)
        },
        last_synced_at: if last_synced.is_empty() {
            None
        } else {
            Some(last_synced)
        },
        syncing: runtime.is_syncing(),
    })
}

#[tauri::command]
pub async fn sync_now(
    app: AppHandle,
    runtime: State<'_, background_sync::SyncRuntime>,
) -> PosResult<crate::models::SyncResult> {
    background_sync::sync_now(&app, &runtime).await
}

#[tauri::command]
pub async fn export_sync_status(
    app: AppHandle,
    runtime: State<'_, background_sync::SyncRuntime>,
) -> PosResult<serde_json::Value> {
    let document = background_sync::export_status(&app, &runtime).await?;
    let store_ref = document
        .get("store_id")
        .and_then(|value| value.as_str())
        .unwrap_or("store");
    let suggested = format!("clothstock-store-export-{store_ref}.json");
    let picker = app.clone();
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        picker
            .dialog()
            .file()
            .set_title("Save store export")
            .set_file_name(&suggested)
            .add_filter("JSON", &["json"])
            .blocking_save_file()
    })
    .await
    .map_err(|_| PosError::msg("Could not open the save dialog."))?;

    let Some(file) = chosen else {
        return Ok(serde_json::json!({ "cancelled": true, "saved": false }));
    };
    let path = file
        .into_path()
        .map_err(|_| PosError::msg("Could not use the selected save location."))?;
    std::fs::write(&path, serde_json::to_vec_pretty(&document)?)?;
    Ok(serde_json::json!({
        "cancelled": false,
        "saved": true,
        "path": path.to_string_lossy(),
    }))
}

#[tauri::command]
pub fn import_server_events(server_events_json: String, app: AppHandle) -> PosResult<String> {
    background_sync::import_server_events_json(&app, &server_events_json)
}

#[cfg(test)]
mod tests {
    use super::{compute_discount_for_lines, load_cart};
    use crate::models::{CartLine, DiscountRow};
    use rusqlite::Connection;

    fn setup_mem_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(include_str!("../migrations/001_init.sql"))
            .unwrap();
        conn.execute_batch(include_str!("../migrations/008_tax_discount_credit.sql"))
            .unwrap();
        conn.execute(
            "INSERT INTO products (id, name, style_code, category_name) VALUES ('p1', 'Jacket', 'JKT', 'Outerwear')",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO variants (id, product_id, sku, size, color, price, cost) VALUES
                ('v1', 'p1', 'SKU-1', 'M', 'Black', '100.00', '50.00'),
                ('v2', 'p1', 'SKU-2', 'L', 'Navy', '50.00', '20.00')",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO store_inventory (variant_id, quantity_on_hand) VALUES ('v1', 10), ('v2', 10)",
            [],
        ).unwrap();
        conn
    }

    #[test]
    fn cart_computes_discount_then_tax() {
        let conn = setup_mem_db();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('tax_rate_percent', '15'), ('active_discount_id', 'd1')",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO discounts (id, name, discount_type, value, is_active, source, one_shot, variant_ids_json)
             VALUES ('d1', 'Promo 20%', 'PERCENT', '20.00', 1, 'ADMIN', 0, '[]')",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO cart_items (variant_id, quantity, unit_price, discount_amount) VALUES ('v1', 1, '100.00', '0.00')",
            [],
        ).unwrap();

        let snap = load_cart(&conn).unwrap();
        assert_eq!(snap.subtotal, "100.00");
        assert_eq!(snap.discount_amount, "20.00");
        // Taxable = 80.00; 15% tax = 12.00; total = 92.00
        assert_eq!(snap.tax_amount, "12.00");
        assert_eq!(snap.total_amount, "92.00");
        assert!(snap.is_discounted);
    }

    #[test]
    fn variant_scoped_discount_only_discounts_matching_lines() {
        let items = vec![
            CartLine {
                variant_id: "v1".into(),
                product_name: "Jacket".into(),
                sku: "SKU-1".into(),
                barcode: None,
                size: "M".into(),
                color: "Black".into(),
                quantity: 1,
                unit_price: "100.00".into(),
                discount_amount: "0.00".into(),
                line_total: "100.00".into(),
                quantity_on_hand: 10,
            },
            CartLine {
                variant_id: "v2".into(),
                product_name: "Jacket".into(),
                sku: "SKU-2".into(),
                barcode: None,
                size: "L".into(),
                color: "Navy".into(),
                quantity: 1,
                unit_price: "50.00".into(),
                discount_amount: "0.00".into(),
                line_total: "50.00".into(),
                quantity_on_hand: 10,
            },
        ];
        let discount = DiscountRow {
            id: "d2".into(),
            name: "V2 10%".into(),
            discount_type: "PERCENT".into(),
            value: "10.00".into(),
            is_active: true,
            source: "POS_ADHOC".into(),
            one_shot: true,
            created_by_name: "cashier1".into(),
            customer_name: "".into(),
            customer_phone: "".into(),
            variant_ids: vec!["v2".into()],
        };
        let disc = compute_discount_for_lines(&items, &discount);
        assert_eq!(format!("{disc:.2}"), "5.00");
    }
}
