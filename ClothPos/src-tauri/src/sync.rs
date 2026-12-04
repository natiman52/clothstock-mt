use crate::error::{PosError, PosResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

pub(crate) struct ServerEvent {
    pub(crate) seq_id: i64,
    event_type: String,
    store: Option<Value>,
    store_code: Option<String>,
    payload: Value,
}

impl ServerEvent {
    pub(crate) fn parse(value: &Value) -> PosResult<Self> {
        let seq_id = value
            .get("seq_id")
            .and_then(Value::as_i64)
            .ok_or_else(|| PosError::msg("Server event is missing its integer seq_id."))?;
        let event_type = value
            .get("event_type")
            .and_then(Value::as_str)
            .filter(|event_type| !event_type.trim().is_empty())
            .ok_or_else(|| PosError::msg("Server event is missing its event_type."))?
            .to_uppercase();

        Ok(Self {
            seq_id,
            event_type,
            store: value
                .get("store")
                .or_else(|| value.get("store_id"))
                .filter(|store| !store.is_null())
                .cloned(),
            store_code: value
                .get("store_code")
                .and_then(Value::as_str)
                .map(str::to_owned),
            payload: value.get("payload").cloned().unwrap_or(Value::Null),
        })
    }

    fn is_inventory_event(&self) -> bool {
        matches!(
            self.event_type.as_str(),
            "INVENTORY_UPDATED" | "STOCK_TRANSFER" | "INVENTORY_DELTA"
        ) || self.event_type.starts_with("LEDGER_")
            || (self.payload.get("variant_id").is_some()
                && (self.payload.get("delta").is_some()
                    || self.payload.get("quantity_on_hand").is_some()))
    }
}

pub(crate) fn upsert_category(conn: &Connection, category: &Value) -> PosResult<bool> {
    let Some(id) = json_i64(category, "id") else {
        return Ok(false);
    };
    conn.execute(
        "INSERT INTO categories (id, name, code, description, is_active)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            code = excluded.code,
            description = excluded.description,
            is_active = excluded.is_active",
        params![
            id,
            json_str(category, "name"),
            json_str(category, "code"),
            json_str(category, "description"),
            if json_bool(category, "is_active") {
                1
            } else {
                0
            },
        ],
    )?;
    Ok(true)
}

fn upsert_staff_user(conn: &Connection, payload: &Value) -> PosResult<()> {
    let Some(user_id) = json_i64(payload, "user_id") else {
        return Ok(());
    };
    conn.execute(
        "INSERT INTO staff_users (id, username, email, first_name, last_name, status, is_active, is_staff, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
            username = excluded.username, email = excluded.email,
            first_name = excluded.first_name, last_name = excluded.last_name,
            status = excluded.status, is_active = excluded.is_active,
            is_staff = excluded.is_staff, updated_at = excluded.updated_at",
        params![
            user_id,
            json_str(payload, "username"),
            json_str(payload, "email"),
            json_str(payload, "first_name"),
            json_str(payload, "last_name"),
            json_str(payload, "status"),
            if json_bool(payload, "is_active") { 1 } else { 0 },
            if matches!(payload.get("is_staff"), Some(Value::Bool(true)))
                || json_i64(payload, "is_staff") == Some(1)
            {
                1
            } else {
                0
            },
            json_str(payload, "updated_at"),
        ],
    )?;
    conn.execute(
        "DELETE FROM staff_store_assignments WHERE user_id = ?1",
        params![user_id],
    )?;
    let store_ids = payload
        .get("store_ids")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let store_codes = payload
        .get("store_codes")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    for (index, store_id) in store_ids.iter().enumerate() {
        let Some(id) = store_id.as_i64() else {
            continue;
        };
        let code = store_codes
            .get(index)
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        conn.execute(
            "INSERT OR REPLACE INTO staff_store_assignments (user_id, store_id, store_code)
             VALUES (?1, ?2, ?3)",
            params![user_id, id, code],
        )?;
    }
    Ok(())
}

enum InventoryMutation {
    Delta {
        variant_id: String,
        delta: i64,
        origin_event_id: Option<String>,
    },
    Snapshot {
        variant_id: String,
        quantity_on_hand: i64,
        updated_at: Option<String>,
    },
}

impl InventoryMutation {
    fn parse(payload: &Value) -> PosResult<Option<Self>> {
        let Some(object) = payload.as_object() else {
            return Err(PosError::msg(
                "Inventory server event payload must be a JSON object.",
            ));
        };
        let variant_id = payload
            .get("variant_id")
            .map(|value| match value {
                Value::String(value) => value.clone(),
                Value::Number(value) => value.to_string(),
                _ => String::new(),
            })
            .unwrap_or_default();
        if variant_id.is_empty() {
            return Ok(None);
        }

        // Delta is the mutation when both fields exist; resulting_balance is
        // descriptive metadata and must not turn a delta into a snapshot.
        if object.contains_key("delta") {
            let delta = inventory_integer(payload, "delta")?.ok_or_else(|| {
                PosError::msg("Inventory delta event contains a non-integer delta.")
            })?;
            let origin_event_id = payload
                .get("origin_event_id")
                .and_then(Value::as_str)
                .filter(|event_id| !event_id.is_empty())
                .map(str::to_owned);
            return Ok(Some(Self::Delta {
                variant_id,
                delta,
                origin_event_id,
            }));
        }

        if object.contains_key("quantity_on_hand") {
            let quantity_on_hand =
                inventory_integer(payload, "quantity_on_hand")?.ok_or_else(|| {
                    PosError::msg(
                        "Inventory snapshot event contains a non-integer quantity_on_hand.",
                    )
                })?;
            let updated_at = match payload.get("updated_at") {
                Some(Value::String(value)) => Some(value.clone()),
                Some(Value::Null) | None => None,
                Some(_) => {
                    return Err(PosError::msg(
                        "Inventory snapshot updated_at must be a string or null.",
                    ))
                }
            };
            return Ok(Some(Self::Snapshot {
                variant_id,
                quantity_on_hand,
                updated_at,
            }));
        }

        Ok(None)
    }
}

fn inventory_integer(payload: &Value, key: &str) -> PosResult<Option<i64>> {
    match payload.get(key) {
        Some(Value::Number(value)) => Ok(value.as_i64()),
        Some(Value::String(value)) => Ok(value.parse().ok()),
        Some(Value::Null) | None => Ok(None),
        Some(_) => Ok(None),
    }
}

fn client() -> reqwest::blocking::Client {
    reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .expect("reqwest client")
}

fn auth_headers(token: &str) -> reqwest::header::HeaderMap {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert(
        reqwest::header::CONTENT_TYPE,
        "application/json".parse().unwrap(),
    );
    headers.insert(reqwest::header::ACCEPT, "application/json".parse().unwrap());
    if !token.is_empty() {
        if let Ok(value) = format!("Token {token}").parse() {
            headers.insert(reqwest::header::AUTHORIZATION, value);
        }
    }
    headers
}

pub fn is_storage_token(value: &str) -> bool {
    matches!(
        value.trim().to_ascii_lowercase().as_str(),
        "" | "storage" | "warehouse" | "central" | "unassigned" | "null" | "none"
    )
}

/// Server location key for register/pull/push: `"storage"` or the retail store id.
pub fn location_key(store_id: &str, store_code: &str) -> String {
    let id = store_id.trim();
    let code = store_code.trim();
    let id_storage = is_storage_token(id);
    let code_storage = is_storage_token(code);
    if id_storage && code_storage {
        return "storage".to_string();
    }
    if !id.is_empty() && !id_storage {
        return id.to_string();
    }
    code.to_string()
}

pub fn storage_bound_store() -> BoundStore {
    BoundStore {
        id: "storage".to_string(),
        code: "STORAGE".to_string(),
        name: "Main Storage".to_string(),
    }
}

fn is_storage_terminal(local_store_id: &str, local_store_code: &str) -> bool {
    is_storage_token(local_store_id) || is_storage_token(local_store_code)
}

fn json_is_storage_id(value: Option<&Value>) -> bool {
    match value {
        None => true,
        Some(Value::Null) => true,
        Some(Value::String(text)) => is_storage_token(text),
        _ => false,
    }
}

pub struct BoundStore {
    pub id: String,
    pub code: String,
    pub name: String,
}

pub fn login(api_url: &str, username: &str, password: &str) -> PosResult<String> {
    let url = format!("{}/api/auth/login/", api_url.trim_end_matches('/'));
    let response = client()
        .post(&url)
        .json(&json!({ "username": username, "password": password }))
        .send()?;
    if !response.status().is_success() {
        let text = response.text().unwrap_or_default();
        return Err(PosError::from_http_body(
            "Login failed. Check the username and password.",
            &text,
        ));
    }
    let body: Value = response.json()?;
    body.get("token")
        .and_then(|t| t.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| PosError::msg("Login succeeded but no token was returned."))
}

pub fn resolve_store_by_code(
    api_url: &str,
    token: &str,
    store_code: &str,
) -> PosResult<BoundStore> {
    let stores = fetch_paginated(api_url, token, "/api/stores/")?;
    find_store_by_code(&stores, store_code).ok_or_else(|| {
        PosError::msg(format!(
            "No store with code '{}' is available to this account. Check the code or ask an owner to assign your account to the store.",
            store_code.trim()
        ))
    })
}

pub fn register_device_for_onboarding(
    api_url: &str,
    token: &str,
    store_id: &str,
    device_id: &str,
) -> PosResult<(String, i64)> {
    let url = format!("{}/api/sync/register/", api_url.trim_end_matches('/'));
    let response = client()
        .post(url)
        .headers(auth_headers(token))
        .json(&json!({
            "store_id": location_key(store_id, store_id),
            "device_id": device_id,
            "app_version": env!("CARGO_PKG_VERSION"),
        }))
        .send()?;
    let status = response.status();
    let body = response.text()?;
    if !status.is_success() {
        return Err(PosError::from_http_body(
            "Could not register this terminal with ClothStock.",
            &body,
        ));
    }

    let body: Value = serde_json::from_str(&body)?;
    let device_secret = body
        .get("device_secret")
        .and_then(Value::as_str)
        .filter(|secret| !secret.is_empty())
        .ok_or_else(|| PosError::msg("sync/register did not return a device secret"))?
        .to_owned();
    let latest_seq = body
        .get("latest_seq")
        .and_then(Value::as_i64)
        .filter(|seq| *seq >= 0)
        .ok_or_else(|| PosError::msg("sync/register returned an invalid latest_seq"))?;
    Ok((device_secret, latest_seq))
}

fn find_store_by_code(stores: &[Value], store_code: &str) -> Option<BoundStore> {
    stores
        .iter()
        .find(|store| {
            json_str(store, "code")
                .trim()
                .eq_ignore_ascii_case(store_code.trim())
        })
        .map(|store| BoundStore {
            id: json_str(store, "id"),
            code: json_str(store, "code"),
            name: json_str(store, "name"),
        })
}

pub fn import_catalog(
    conn: &Connection,
    api_url: &str,
    token: &str,
    store_id: &str,
) -> PosResult<usize> {
    bootstrap_catalog(conn, api_url, token, store_id)
}

pub(crate) fn apply_server_event(
    conn: &Connection,
    event: &ServerEvent,
    local_store_id: &str,
    local_store_code: &str,
) -> PosResult<()> {
    let payload = &event.payload;
    if event.event_type == "LEDGER_STOCK_ADJUSTMENT"
        && !should_apply_inventory_event(event, local_store_id, local_store_code)
    {
        eprintln!(
            "[sync] skipped unscoped or foreign ledger stock adjustment: seq_id={}, store={}",
            event.seq_id,
            event.store.as_ref().unwrap_or(&Value::Null)
        );
        return Ok(());
    }
    if event.is_inventory_event() {
        if !should_apply_inventory_event(event, local_store_id, local_store_code)
            && event.event_type != "STOCK_TRANSFER"
        {
            return Ok(());
        }
        return apply_inventory_mutation(conn, event, local_store_id, local_store_code);
    }

    match event.event_type.as_str() {
        "CATEGORY_CREATED" | "CATEGORY_UPDATED" => {
            upsert_category(conn, payload)?;
        }
        "CATEGORY_DELETED" => {
            if let Some(id) = json_i64(&payload, "id") {
                conn.execute("DELETE FROM categories WHERE id = ?1", params![id])?;
            }
        }
        "PRODUCT_CREATED" | "PRODUCT_UPDATED" => {
            let id = json_str(&payload, "id");
            if id.is_empty() {
                return Ok(());
            }
            conn.execute(
                "INSERT INTO products (id, name, style_code, description, category_id, category_name, is_active, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name, style_code = excluded.style_code,
                    description = excluded.description, category_id = excluded.category_id,
                    category_name = excluded.category_name, is_active = excluded.is_active,
                    updated_at = excluded.updated_at",
                params![
                    id,
                    json_str(&payload, "name"),
                    json_str(&payload, "style_code"),
                    json_str(&payload, "description"),
                    json_i64(&payload, "category_id"),
                    payload.get("category").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    if json_bool(&payload, "is_active") { 1 } else { 0 },
                    json_str(&payload, "created_at"),
                    json_str(&payload, "updated_at"),
                ],
            )?;
        }
        "PRODUCT_DELETED" => {
            let id = json_str(&payload, "id");
            if !id.is_empty() {
                conn.execute("DELETE FROM products WHERE id = ?1", params![id])?;
            }
        }
        "VARIANT_CREATED" | "VARIANT_UPDATED" => {
            let id = json_str(&payload, "id");
            if id.is_empty() {
                return Ok(());
            }
            upsert_variant(conn, payload)?;
        }
        "VARIANT_DELETED" => {
            let id = json_str(&payload, "id");
            if !id.is_empty() {
                conn.execute("DELETE FROM variants WHERE id = ?1", params![id])?;
            }
        }
        "USER_CREATED" | "USER_UPDATED" | "USER_STORES_UPDATED" => {
            upsert_staff_user(conn, &payload)?;
        }
        "SETTINGS_UPDATED" => {
            apply_settings_payload(conn, payload)?;
        }
        "DISCOUNT_CREATED" | "DISCOUNT_UPDATED" => {
            upsert_discount(conn, payload)?;
        }
        "DISCOUNT_DELETED" => {
            let id = json_str(payload, "id");
            if !id.is_empty() {
                conn.execute("DELETE FROM discounts WHERE id = ?1", params![id])?;
            }
        }
        "CREDIT_PAYMENT_CREATED" => {
            apply_credit_payment_event(conn, payload)?;
        }
        "BARCODE_PRINTED" => {
            apply_barcode_printed(conn, payload)?;
        }
        _ => {}
    }
    Ok(())
}

fn apply_inventory_mutation(
    conn: &Connection,
    event: &ServerEvent,
    local_store_id: &str,
    local_store_code: &str,
) -> PosResult<()> {
    if event.event_type == "STOCK_TRANSFER" {
        return apply_stock_transfer(conn, event, local_store_id, local_store_code);
    }

    let Some(mutation) = InventoryMutation::parse(&event.payload)? else {
        return Ok(());
    };
    match mutation {
        InventoryMutation::Delta {
            variant_id,
            delta,
            origin_event_id,
        } => {
            if let Some(origin_event_id) = origin_event_id {
                let already_applied_locally: bool = conn.query_row(
                    "SELECT EXISTS(
                        SELECT 1 FROM pending_sync_events WHERE event_id = ?1
                    )",
                    params![origin_event_id],
                    |row| row.get(0),
                )?;
                if already_applied_locally {
                    eprintln!(
                        "[sync] skipped echoed inventory event: origin_event_id={origin_event_id}, \
                         variant_id={variant_id}, seq_id={}",
                        event.seq_id
                    );
                    return Ok(());
                }
            }
            conn.execute(
                "INSERT INTO store_inventory (variant_id, quantity_on_hand, updated_at)
                 VALUES (?1, ?2, datetime('now'))
                 ON CONFLICT(variant_id) DO UPDATE SET
                    quantity_on_hand = quantity_on_hand + ?2,
                    updated_at = datetime('now')",
                params![variant_id, delta],
            )?;
        }
        InventoryMutation::Snapshot {
            variant_id,
            quantity_on_hand,
            updated_at,
        } => {
            conn.execute(
                "INSERT INTO store_inventory (variant_id, quantity_on_hand, updated_at)
                 VALUES (?1, ?2, COALESCE(?3, datetime('now')))
                 ON CONFLICT(variant_id) DO UPDATE SET
                    quantity_on_hand = excluded.quantity_on_hand,
                    updated_at = excluded.updated_at",
                params![variant_id, quantity_on_hand, updated_at],
            )?;
        }
    }
    Ok(())
}

fn apply_stock_transfer(
    conn: &Connection,
    event: &ServerEvent,
    local_store_id: &str,
    local_store_code: &str,
) -> PosResult<()> {
    let payload = &event.payload;
    let variant_id = payload
        .get("variant_id")
        .map(|value| match value {
            Value::String(value) => value.clone(),
            Value::Number(value) => value.to_string(),
            _ => String::new(),
        })
        .unwrap_or_default();
    if variant_id.is_empty() {
        return Err(PosError::msg(format!(
            "Stock transfer event seq_id={} is missing variant_id.",
            event.seq_id
        )));
    }

    let signed_delta = if transfer_endpoint_matches(
        payload,
        "from_store_id",
        "from_store_code",
        local_store_id,
        local_store_code,
    ) {
        let quantity = inventory_integer(payload, "delta")?
            .and_then(i64::checked_abs)
            .ok_or_else(|| {
                PosError::msg(format!(
                    "Stock transfer event seq_id={} is missing a valid integer delta.",
                    event.seq_id
                ))
            })?;
        Some(quantity.checked_neg().ok_or_else(|| {
            PosError::msg(format!(
                "Stock transfer event seq_id={} has an unrepresentable delta.",
                event.seq_id
            ))
        })?)
    } else if transfer_endpoint_matches(
        payload,
        "to_store_id",
        "to_store_code",
        local_store_id,
        local_store_code,
    ) {
        Some(
            inventory_integer(payload, "delta")?
                .and_then(i64::checked_abs)
                .ok_or_else(|| {
                    PosError::msg(format!(
                        "Stock transfer event seq_id={} is missing a valid integer delta.",
                        event.seq_id
                    ))
                })?,
        )
    } else {
        None
    };

    let Some(signed_delta) = signed_delta else {
        eprintln!(
            "[sync] skipped stock transfer not involving this store: seq_id={}, store_id={}",
            event.seq_id, local_store_id
        );
        return Ok(());
    };

    conn.execute(
        "INSERT INTO store_inventory (variant_id, quantity_on_hand, updated_at)
         VALUES (?1, ?2, datetime('now'))
         ON CONFLICT(variant_id) DO UPDATE SET
            quantity_on_hand = store_inventory.quantity_on_hand + excluded.quantity_on_hand,
            updated_at = datetime('now')",
        params![variant_id, signed_delta],
    )?;
    Ok(())
}

fn transfer_endpoint_matches(
    payload: &Value,
    store_id_key: &str,
    store_code_key: &str,
    local_store_id: &str,
    local_store_code: &str,
) -> bool {
    let store_id = payload.get(store_id_key);
    if is_storage_terminal(local_store_id, local_store_code) && json_is_storage_id(store_id) {
        return true;
    }
    let store_id = store_id.filter(|value| !value.is_null());
    if let Some(store_id) = store_id {
        return store_id
            .as_str()
            .map(str::to_owned)
            .or_else(|| store_id.as_i64().map(|id| id.to_string()))
            .is_some_and(|id| !local_store_id.is_empty() && id == local_store_id);
    }

    payload
        .get(store_code_key)
        .and_then(Value::as_str)
        .is_some_and(|code| {
            !local_store_code.is_empty() && code.eq_ignore_ascii_case(local_store_code)
        })
}

fn should_apply_inventory_event(
    event: &ServerEvent,
    local_store_id: &str,
    local_store_code: &str,
) -> bool {
    if is_storage_terminal(local_store_id, local_store_code) {
        return event.store.as_ref().is_none_or(Value::is_null)
            || json_is_storage_id(event.payload.get("store_id"))
            || event
                .payload
                .get("store_code")
                .and_then(Value::as_str)
                .is_some_and(is_storage_token);
    }
    event_targets_this_store(event, local_store_id, local_store_code)
}

fn event_targets_this_store(
    event: &ServerEvent,
    local_store_id: &str,
    local_store_code: &str,
) -> bool {
    if is_storage_terminal(local_store_id, local_store_code) {
        return should_apply_inventory_event(event, local_store_id, local_store_code);
    }
    if local_store_id.is_empty() {
        return false;
    }

    let payload_id = event
        .payload
        .get("store_id")
        .filter(|value| !value.is_null());
    let event_store_id = event.store.as_ref();
    let payload_code = event.payload.get("store_code").and_then(Value::as_str);
    let event_code = event.store_code.as_deref();

    let id_matches = |value: &Value| {
        value
            .as_str()
            .map(str::to_owned)
            .or_else(|| value.as_i64().map(|number| number.to_string()))
            .is_some_and(|id| id == local_store_id)
    };
    let code_matches =
        |code: &str| !local_store_code.is_empty() && code.eq_ignore_ascii_case(local_store_code);

    // A non-null ServerEvent.store FK is authoritative. When it is absent,
    // require an explicit matching store ID or code in the event payload.
    if let Some(store_id) = event_store_id {
        return id_matches(store_id);
    }

    let identifiers = [
        payload_id.map(id_matches),
        payload_code.map(code_matches),
        event_code.map(code_matches),
    ];
    !identifiers.iter().any(|matches| *matches == Some(false))
        && identifiers.iter().any(|matches| *matches == Some(true))
}

fn bootstrap_catalog(
    conn: &Connection,
    api_url: &str,
    token: &str,
    store_id: &str,
) -> PosResult<usize> {
    let categories = fetch_paginated(api_url, token, "/api/categories/")?;
    for category in categories {
        upsert_category(conn, &category)?;
    }
    crate::db::set_setting(conn, "categories_bootstrapped", "1")?;

    let products = fetch_paginated(api_url, token, "/api/products/")?;
    let mut imported = 0;
    for product in products {
        upsert_product(conn, &product)?;
        if let Some(variants) = product.get("variants").and_then(|v| v.as_array()) {
            for variant in variants {
                upsert_variant(conn, variant)?;
                imported += 1;
            }
        }
    }
    // Standalone variant endpoint covers SKUs not nested on the product list.
    if let Ok(variants) = fetch_paginated(api_url, token, "/api/variants/") {
        for variant in variants {
            upsert_variant(conn, &variant)?;
        }
    }
    refresh_inventory(conn, api_url, token, store_id)?;
    let _ = refresh_finance_state(conn, api_url, token);
    Ok(imported)
}

pub(crate) fn apply_settings_payload(conn: &Connection, payload: &Value) -> PosResult<()> {
    let rate = json_str(payload, "tax_rate_percent");
    if !rate.is_empty() {
        crate::db::set_setting(conn, "tax_rate_percent", &rate)?;
    }
    Ok(())
}

pub(crate) fn upsert_discount(conn: &Connection, discount: &Value) -> PosResult<()> {
    let id = json_str(discount, "id");
    if id.is_empty() {
        return Ok(());
    }
    let variant_ids: Vec<String> = discount
        .get("variant_ids")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    item.as_str()
                        .map(str::to_owned)
                        .or_else(|| item.as_i64().map(|n| n.to_string()))
                })
                .collect()
        })
        .unwrap_or_default();
    let variant_ids_json = serde_json::to_string(&variant_ids).unwrap_or_else(|_| "[]".to_string());
    let store_id = discount
        .get("store_id")
        .or_else(|| discount.get("store"))
        .and_then(|v| {
            v.as_str()
                .map(str::to_owned)
                .or_else(|| v.as_i64().map(|n| n.to_string()))
        });
    conn.execute(
        "INSERT INTO discounts (
            id, name, discount_type, value, is_active, source, one_shot,
            store_id, created_by_name, customer_name, customer_phone, variant_ids_json, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            discount_type = excluded.discount_type,
            value = excluded.value,
            is_active = excluded.is_active,
            source = excluded.source,
            one_shot = excluded.one_shot,
            store_id = excluded.store_id,
            created_by_name = excluded.created_by_name,
            customer_name = excluded.customer_name,
            customer_phone = excluded.customer_phone,
            variant_ids_json = excluded.variant_ids_json,
            updated_at = excluded.updated_at",
        params![
            id,
            json_str(discount, "name"),
            {
                let dt = json_str(discount, "discount_type");
                if dt.is_empty() { "PERCENT".to_string() } else { dt }
            },
            {
                let v = json_str(discount, "value");
                if v.is_empty() { "0.00".to_string() } else { v }
            },
            if json_bool(discount, "is_active") { 1 } else { 0 },
            {
                let src = json_str(discount, "source");
                if src.is_empty() { "ADMIN".to_string() } else { src }
            },
            if matches!(discount.get("one_shot"), Some(Value::Bool(true)))
                || json_i64(discount, "one_shot") == Some(1)
            {
                1
            } else {
                0
            },
            store_id,
            json_str(discount, "created_by_name"),
            json_str(discount, "customer_name"),
            json_str(discount, "customer_phone"),
            variant_ids_json,
            json_str(discount, "updated_at"),
        ],
    )?;
    Ok(())
}

fn apply_credit_payment_event(conn: &Connection, payload: &Value) -> PosResult<()> {
    let payment_id = json_str(payload, "id");
    let sale_id = json_str(payload, "sale_id");
    if payment_id.is_empty() || sale_id.is_empty() {
        return Ok(());
    }
    let sale_exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sales WHERE id = ?1)",
        params![sale_id],
        |row| row.get(0),
    )?;
    if !sale_exists {
        return Ok(());
    }
    let already_recorded: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM credit_payments WHERE id = ?1)",
        params![payment_id],
        |row| row.get(0),
    )?;
    if already_recorded {
        conn.execute(
            "UPDATE credit_payments SET sync_status = 'SYNCED' WHERE id = ?1",
            params![payment_id],
        )?;
        return Ok(());
    }
    conn.execute(
        "INSERT INTO credit_payments (id, sale_id, customer_phone, amount, cashier_name, notes, received_at, sync_status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'SYNCED')",
        params![
            payment_id,
            sale_id,
            json_str(payload, "customer_phone"),
            json_str(payload, "amount"),
            json_str(payload, "cashier_name"),
            json_str(payload, "notes"),
            json_str(payload, "received_at"),
        ],
    )?;
    let next_paid = json_str(payload, "amount_paid");
    let next_credit = json_str(payload, "amount_on_credit");
    if !next_paid.is_empty() && !next_credit.is_empty() {
        let has_pending_local: bool = conn
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM pending_sync_events
                    WHERE event_type = 'CREDIT_PAYMENT'
                      AND status IN ('PENDING', 'EXPORTED')
                      AND json_extract(payload_json, '$.sale_id') = ?1
                )",
                params![sale_id],
                |row| row.get(0),
            )
            .unwrap_or(false);
        let local_credit: String = conn
            .query_row(
                "SELECT amount_on_credit FROM sales WHERE id = ?1",
                params![sale_id],
                |row| row.get(0),
            )
            .unwrap_or_default();
        let local_credit_val = crate::models::parse_money(&local_credit);
        let next_credit_val = crate::models::parse_money(&next_credit);

        // If a local payment is still queued, avoid inflating local credit back up;
        // push reconciliation will finalize the authoritative balance.
        if !has_pending_local || next_credit_val <= local_credit_val {
            conn.execute(
                "UPDATE sales SET amount_paid = ?1, amount_on_credit = ?2 WHERE id = ?3",
                params![next_paid, next_credit, sale_id],
            )?;
        }
    }
    Ok(())
}

pub(crate) fn refresh_finance_state(
    conn: &Connection,
    api_url: &str,
    token: &str,
) -> PosResult<()> {
    let settings_url = format!("{}/api/settings/", api_url.trim_end_matches('/'));
    if let Ok(resp) = client().get(&settings_url).headers(auth_headers(token)).send() {
        if resp.status().is_success() {
            if let Ok(body) = resp.json::<Value>() {
                apply_settings_payload(conn, &body)?;
            }
        }
    }
    if let Ok(discounts) = fetch_paginated(api_url, token, "/api/discounts/?is_active=true") {
        for d in discounts {
            upsert_discount(conn, &d)?;
        }
    }
    crate::db::set_setting(conn, "finance_bootstrapped", "1")?;
    Ok(())
}

fn refresh_inventory(
    conn: &Connection,
    api_url: &str,
    token: &str,
    store_id: &str,
) -> PosResult<()> {
    let path = if is_storage_token(store_id) {
        "/api/inventory/storage/".to_string()
    } else {
        format!("/api/inventory/?store={store_id}")
    };
    let rows = fetch_paginated(api_url, token, &path)?;
    for row in rows {
        let variant_id = row
            .get("variant")
            .map(|v| match v {
                Value::String(s) => s.clone(),
                other => other.to_string().replace('"', ""),
            })
            .unwrap_or_default();
        if variant_id.is_empty() {
            continue;
        }
        let exists: Option<String> = conn
            .query_row(
                "SELECT id FROM variants WHERE id = ?1",
                params![variant_id],
                |r| r.get(0),
            )
            .optional()?;
        if exists.is_none() {
            continue;
        }
        let qty = row
            .get("quantity_on_hand")
            .and_then(|v| v.as_i64())
            .unwrap_or(0);
        conn.execute(
            "INSERT INTO store_inventory (variant_id, quantity_on_hand, updated_at)
             VALUES (?1, ?2, datetime('now'))
             ON CONFLICT(variant_id) DO UPDATE SET
                quantity_on_hand = excluded.quantity_on_hand,
                updated_at = excluded.updated_at",
            params![variant_id, qty],
        )?;
    }
    Ok(())
}

fn upsert_product(conn: &Connection, product: &Value) -> PosResult<()> {
    let id = json_str(product, "id");
    if id.is_empty() {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO products (id, name, style_code, description, category_id, category_name, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name, style_code = excluded.style_code,
            description = excluded.description, category_name = excluded.category_name,
            is_active = excluded.is_active",
        params![
            id,
            json_str(product, "name"),
            json_str(product, "style_code"),
            json_str(product, "description"),
            json_i64(product, "category"),
            json_str(product, "category_name"),
            if json_bool(product, "is_active") { 1 } else { 0 },
            json_str(product, "created_at"),
            json_str(product, "updated_at"),
        ],
    )?;
    Ok(())
}

fn upsert_variant(conn: &Connection, variant: &Value) -> PosResult<()> {
    let id = json_str(variant, "id");
    let product_id = match variant.get("product") {
        Some(Value::String(s)) => s.clone(),
        Some(other) => other.to_string().replace('"', ""),
        None => json_str(variant, "product_id"),
    };
    if id.is_empty() || product_id.is_empty() {
        return Ok(());
    }
    let incoming_status = {
        let value = json_str(variant, "barcode_status");
        if value.is_empty() {
            "GENERATED".into()
        } else {
            value
        }
    };
    let incoming_source = {
        let value = json_str(variant, "barcode_source");
        if value.is_empty() {
            "GENERATED".into()
        } else {
            value
        }
    };
    let current_status: Option<String> = conn
        .query_row(
            "SELECT barcode_status FROM variants WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .optional()?;
    let status = match current_status.as_deref() {
        Some("PRINTED") if incoming_status != "PRINTED" && incoming_status != "FILLED" => {
            "PRINTED".to_string()
        }
        _ => incoming_status,
    };
    let printed_at = variant
        .get("printed_at")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty());
    conn.execute(
        "INSERT INTO variants (id, product_id, sku, barcode, size, color, price, cost, is_active, barcode_source, barcode_status, printed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(id) DO UPDATE SET
            sku = excluded.sku, barcode = excluded.barcode, size = excluded.size,
            color = excluded.color, price = excluded.price, cost = excluded.cost,
            is_active = excluded.is_active, barcode_source = excluded.barcode_source,
            barcode_status = excluded.barcode_status,
            printed_at = COALESCE(excluded.printed_at, variants.printed_at)",
        params![
            id,
            product_id,
            json_str(variant, "sku"),
            variant
                .get("barcode")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty()),
            json_str(variant, "size"),
            json_str(variant, "color"),
            json_str(variant, "price"),
            json_str(variant, "cost"),
            if json_bool(variant, "is_active") {
                1
            } else {
                0
            },
            incoming_source,
            status,
            printed_at,
        ],
    )?;
    Ok(())
}

fn apply_barcode_printed(conn: &Connection, payload: &Value) -> PosResult<()> {
    let mut ids: Vec<String> = payload
        .get("variant_ids")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    if let Some(one) = payload.get("variant_id").and_then(Value::as_str) {
        ids.push(one.to_string());
    }
    let printed_at = payload
        .get("printed_at")
        .and_then(Value::as_str)
        .unwrap_or("");
    for id in ids {
        conn.execute(
            "UPDATE variants
             SET barcode_status = 'PRINTED',
                 printed_at = CASE WHEN ?2 = '' THEN datetime('now') ELSE ?2 END
             WHERE id = ?1 AND barcode_source = 'GENERATED'",
            params![id, printed_at],
        )?;
    }
    Ok(())
}

fn fetch_paginated(api_url: &str, token: &str, path: &str) -> PosResult<Vec<Value>> {
    let mut url = format!("{}{path}", api_url.trim_end_matches('/'));
    let mut all = Vec::new();
    for _ in 0..50 {
        let response = client().get(&url).headers(auth_headers(token)).send()?;
        if !response.status().is_success() {
            let body = response.text().unwrap_or_default();
            return Err(PosError::from_http_body(
                "Could not load catalog from ClothStock.",
                &body,
            ));
        }
        let body: Value = response.json()?;
        if let Some(results) = body.get("results").and_then(|v| v.as_array()) {
            all.extend(results.clone());
            match body.get("next").and_then(|v| v.as_str()) {
                Some(next) if !next.is_empty() => url = next.to_string(),
                _ => break,
            }
        } else if let Some(arr) = body.as_array() {
            all.extend(arr.clone());
            break;
        } else {
            break;
        }
    }
    Ok(all)
}

pub fn qz_certificate(api_url: &str, token: &str) -> PosResult<String> {
    if token.trim().is_empty() {
        return Err(PosError::msg(
            "Sign in to ClothStock so QZ Tray print requests can be signed.",
        ));
    }
    let url = format!(
        "{}/api/barcodes/qz/certificate/",
        api_url.trim_end_matches('/')
    );
    let response = client().get(&url).headers(auth_headers(token)).send()?;
    if !response.status().is_success() {
        let body = response.text().unwrap_or_default();
        return Err(PosError::from_http_body(
            "Could not load the QZ Tray certificate.",
            &body,
        ));
    }
    let body: Value = response.json()?;
    body.get("certificate")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .ok_or_else(|| PosError::msg("ClothStock did not return a QZ Tray certificate."))
}

pub fn qz_sign(api_url: &str, token: &str, request: &str) -> PosResult<String> {
    if token.trim().is_empty() {
        return Err(PosError::msg(
            "Sign in to ClothStock so QZ Tray print requests can be signed.",
        ));
    }
    if request.trim().is_empty() {
        return Err(PosError::msg("QZ Tray signing payload is empty."));
    }
    let url = format!("{}/api/barcodes/qz/sign/", api_url.trim_end_matches('/'));
    let response = client()
        .post(&url)
        .headers(auth_headers(token))
        .json(&json!({ "request": request }))
        .send()?;
    if !response.status().is_success() {
        let body = response.text().unwrap_or_default();
        return Err(PosError::from_http_body(
            "Could not sign the QZ Tray print request.",
            &body,
        ));
    }
    let body: Value = response.json()?;
    body.get("signature")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .ok_or_else(|| PosError::msg("ClothStock did not return a QZ Tray signature."))
}

pub(crate) fn json_str(value: &Value, key: &str) -> String {
    match value.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Null) | None => String::new(),
        Some(other) => other.to_string(),
    }
}

pub(crate) fn json_i64(value: &Value, key: &str) -> Option<i64> {
    match value.get(key) {
        Some(Value::Number(n)) => n.as_i64(),
        Some(Value::String(s)) => s.parse().ok(),
        _ => None,
    }
}

pub(crate) fn json_bool(value: &Value, key: &str) -> bool {
    match value.get(key) {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_i64() == Some(1),
        Some(Value::String(s)) => s == "true" || s == "1",
        None => true,
        _ => true,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        apply_server_event, event_targets_this_store, find_store_by_code, location_key, ServerEvent,
    };
    use rusqlite::Connection;
    use serde_json::{json, Value};

    fn parse_event(value: &Value) -> ServerEvent {
        ServerEvent::parse(value).unwrap()
    }

    #[test]
    fn location_key_uses_storage_when_unbound() {
        assert_eq!(location_key("", ""), "storage");
        assert_eq!(location_key("storage", "STORAGE"), "storage");
        assert_eq!(location_key("12", "SUMMIT-01"), "12");
        assert_eq!(location_key("", "SUMMIT-01"), "SUMMIT-01");
    }

    #[test]
    fn resolves_existing_store_by_code_case_insensitively() {
        let stores = vec![json!({
            "id": 14,
            "code": "SOHO-01",
            "name": "Soho Flagship"
        })];

        let store = find_store_by_code(&stores, " soho-01 ").unwrap();
        assert_eq!(store.id, "14");
        assert_eq!(store.code, "SOHO-01");
        assert_eq!(store.name, "Soho Flagship");
    }

    #[test]
    fn does_not_resolve_store_by_its_name() {
        let stores = vec![json!({
            "id": 14,
            "code": "SOHO-01",
            "name": "Soho Flagship"
        })];

        assert!(find_store_by_code(&stores, "Soho Flagship").is_none());
    }

    #[test]
    fn inventory_events_for_storage_target_a_storage_terminal() {
        let event = parse_event(&json!({
            "seq_id": 25,
            "store": null,
            "event_type": "INVENTORY_DELTA",
            "payload": {
                "store_id": null,
                "store_code": "STORAGE",
                "variant_id": "variant-1",
                "delta": -1
            }
        }));

        assert!(event_targets_this_store(&event, "storage", "STORAGE"));
        assert!(event_targets_this_store(&event, "", ""));
    }

    #[test]
    fn inventory_events_for_warehouse_do_not_target_a_store() {
        let event = parse_event(&json!({
            "seq_id": 25,
            "store": null,
            "event_type": "INVENTORY_SNAPSHOT",
            "payload": {
                "store_id": null,
                "store_code": "STORAGE",
                "variant_id": "variant-1",
                "quantity_on_hand": 0
            }
        }));

        assert!(!event_targets_this_store(&event, "store-1", "STORE-1"));
    }

    #[test]
    fn inventory_events_for_bound_store_target_the_store() {
        let event = parse_event(&json!({
            "seq_id": 25,
            "store": 12,
            "event_type": "INVENTORY_DELTA",
            "payload": {
                "store_id": 12,
                "store_code": "STORE-1",
                "variant_id": "variant-1",
                "delta": 1
            }
        }));

        assert!(event_targets_this_store(&event, "12", "STORE-1"));
    }

    #[test]
    fn applies_foreign_and_storage_inventory_events_and_processes_next_event() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE categories (
                id INTEGER PRIMARY KEY,
                name TEXT,
                code TEXT,
                description TEXT,
                is_active INTEGER
            );
            CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );",
        )
        .unwrap();
        let event = json!({
            "seq_id": 25,
            "store": 19,
            "event_type": "INVENTORY_DELTA",
            "payload": {"variant_id": "variant-1", "delta": -1}
        });
        let storage_transfer = json!({
            "seq_id": 26,
            "store": null,
            "store_code": "STORAGE",
            "event_type": "STOCK_TRANSFER",
            "payload": {
                "from_store_id": null,
                "from_store_code": "STORAGE",
                "to_store_id": 12,
                "to_store_code": "STORE-1",
                "variant_id": "variant-1",
                "delta": 2,
                "from_balance": 0,
                "to_balance": 5
            }
        });
        let next_event = json!({
            "seq_id": 27,
            "store": null,
            "event_type": "CATEGORY_CREATED",
            "payload": {"id": 7, "name": "Tops", "code": "TOP", "is_active": true}
        });

        conn.execute(
            "INSERT INTO store_inventory (variant_id, quantity_on_hand) VALUES ('variant-1', 4)",
            [],
        )
        .unwrap();
        apply_server_event(&conn, &parse_event(&event), "12", "STORE-1").unwrap();
        apply_server_event(&conn, &parse_event(&storage_transfer), "12", "STORE-1").unwrap();
        assert!(apply_server_event(&conn, &parse_event(&next_event), "12", "STORE-1").is_ok());
        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 5);
        let category_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM categories WHERE id = 7", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(category_count, 1);
    }

    #[test]
    fn subtracts_transfer_delta_from_source_store() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('3f5ad230-e321-42e3-bc6a-24a4c3fd2951', 10);",
        )
        .unwrap();
        let event = parse_event(&json!({
            "seq_id": 26,
            "store": null,
            "store_code": "STORAGE",
            "event_type": "STOCK_TRANSFER",
            "payload": {
                "delta": 5,
                "store_id": null,
                "store_code": "STORAGE",
                "to_balance": 5,
                "variant_id": "3f5ad230-e321-42e3-bc6a-24a4c3fd2951",
                "to_store_id": null,
                "variant_sku": "CHS-2867-BLA-2XL",
                "from_balance": 5,
                "from_store_id": 1,
                "to_store_code": "STORAGE",
                "from_store_code": "SUMMIT-01"
            }
        }));
        apply_server_event(&conn, &event, "1", "SUMMIT-01").unwrap();

        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = '3f5ad230-e321-42e3-bc6a-24a4c3fd2951'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 5);
    }

    #[test]
    fn does_not_apply_local_sale_delta_twice_after_server_acknowledges_it() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            CREATE TABLE pending_sync_events (
                event_id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                status TEXT NOT NULL,
                last_error TEXT,
                created_at TEXT NOT NULL
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('variant-1', 4);
            INSERT INTO pending_sync_events (
                event_id, event_type, payload_json, status, created_at
            ) VALUES ('sale-event-1', 'SALE', '{}', 'SYNCED', 'now');",
        )
        .unwrap();
        let event = json!({
            "seq_id": 25,
            "store": 12,
            "event_type": "INVENTORY_DELTA",
            "payload": {
                "store_id": "12",
                "store_code": "STORE-1",
                "variant_id": "variant-1",
                "delta": -2,
                "resulting_balance": 4,
                "origin_event_id": "sale-event-1"
            }
        });

        assert!(apply_server_event(&conn, &parse_event(&event), "12", "STORE-1").is_ok());
        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 4);
    }

    #[test]
    fn applies_foreign_origin_stock_delta_to_matching_store() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            CREATE TABLE pending_sync_events (
                event_id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                status TEXT NOT NULL,
                last_error TEXT,
                created_at TEXT NOT NULL
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('variant-1', 5);",
        )
        .unwrap();
        let event = json!({
            "seq_id": 25,
            "store": 12,
            "event_type": "INVENTORY_DELTA",
            "payload": {
                "store_id": "12",
                "store_code": "STORE-1",
                "variant_id": "variant-1",
                "delta": -1,
                "origin_event_id": "another-device-sale"
            }
        });

        assert!(apply_server_event(&conn, &parse_event(&event), "12", "STORE-1").is_ok());
        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 4);
    }

    #[test]
    fn applies_ledger_delta_without_treating_resulting_balance_as_a_snapshot() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('variant-1', 10);",
        )
        .unwrap();
        let event = parse_event(&json!({
            "seq_id": 38,
            "store": 12,
            "event_type": "LEDGER_STOCK_ADJUSTMENT",
            "payload": {
                "delta": 1,
                "reason": "STOCK_ADJUSTMENT",
                "store_id": 12,
                "ledger_id": 38,
                "store_code": "STORE-1",
                "variant_id": "variant-1",
                "variant_sku": "SKU-1",
                "previous_balance": 10,
                "resulting_balance": 11
            }
        }));

        apply_server_event(&conn, &event, "12", "STORE-1").unwrap();
        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 11);
    }

    #[test]
    fn skips_foreign_and_unscoped_ledger_stock_adjustments() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('variant-1', 10);",
        )
        .unwrap();

        for event in [
            json!({
                "seq_id": 39,
                "store": null,
                "event_type": "LEDGER_STOCK_ADJUSTMENT",
                "payload": {"variant_id": "variant-1", "delta": 5}
            }),
            json!({
                "seq_id": 40,
                "store": 19,
                "event_type": "LEDGER_STOCK_ADJUSTMENT",
                "payload": {"variant_id": "variant-1", "delta": 5}
            }),
        ] {
            apply_server_event(&conn, &parse_event(&event), "12", "STORE-1").unwrap();
        }

        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 10);
    }

    #[test]
    fn applies_matching_absolute_snapshot_including_zero_and_updated_at() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('variant-1', 8);",
        )
        .unwrap();
        let event = parse_event(&json!({
            "seq_id": 39,
            "store": null,
            "store_code": "STORE-1",
            "event_type": "INVENTORY_SNAPSHOT",
            "payload": {
                "store_id": null,
                "store_code": "STORE-1",
                "updated_at": "2026-11-23T16:10:52.140382+00:00",
                "variant_id": "variant-1",
                "variant_sku": "SKU-1",
                "quantity_on_hand": 0
            }
        }));

        apply_server_event(&conn, &event, "12", "STORE-1").unwrap();
        let (quantity, updated_at): (i64, String) = conn
            .query_row(
                "SELECT quantity_on_hand, updated_at FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(quantity, 0);
        assert_eq!(updated_at, "2026-11-23T16:10:52.140382+00:00");
    }

    #[test]
    fn applies_storage_level_absolute_snapshot() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE store_inventory (
                variant_id TEXT PRIMARY KEY,
                quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT
            );
            INSERT INTO store_inventory (variant_id, quantity_on_hand)
                VALUES ('variant-1', 7);",
        )
        .unwrap();
        let event = parse_event(&json!({
            "seq_id": 40,
            "store": null,
            "store_code": null,
            "event_type": "INVENTORY_UPDATED",
            "payload": {
                "store_id": null,
                "store_code": "STORAGE",
                "updated_at": "2026-11-23T16:10:52.140382+00:00",
                "variant_id": "variant-1",
                "quantity_on_hand": 0
            }
        }));

        apply_server_event(&conn, &event, "12", "STORE-1").unwrap();
        let quantity: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(quantity, 0);
    }

    #[test]
    fn accepts_global_and_matching_store_events() {
        let global_event = json!({
            "seq_id": 24,
            "store": null,
            "event_type": "PRODUCT_UPDATED",
            "payload": {"id": "product-1"}
        });
        let store_event = json!({
            "seq_id": 25,
            "store": 12,
            "event_type": "INVENTORY_DELTA",
            "payload": {"store_id": "12", "store_code": "STORE-1"}
        });

        assert!(!event_targets_this_store(
            &parse_event(&global_event),
            "12",
            "STORE-1"
        ));
        assert!(event_targets_this_store(
            &parse_event(&store_event),
            "12",
            "STORE-1"
        ));
    }
}
