//! One-time first-launch onboarding.
//!
//! The password is never stored in plaintext. An Argon2id hash is kept in the
//! local SQLite `settings` table together with an `initialized=1` flag.
//! After this succeeds, later launches skip this flow entirely (no login screen).

use crate::db::{get_setting, log_action, set_setting};
use crate::error::{PosError, PosResult};
use crate::models::TerminalSettings;
use crate::sync;
use argon2::password_hash::{rand_core::OsRng, PasswordHasher, SaltString};
use argon2::Argon2;
use rusqlite::Connection;
use serde_json::json;

pub const MIN_PASSWORD_LEN: usize = 8;

pub fn hash_password(password: &str) -> PosResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| PosError::msg(format!("Could not hash password: {e}")))
}

pub fn validate(
    _store_code: &str,
    username: &str,
    password: &str,
    password_confirm: &str,
) -> PosResult<()> {
    if username.trim().is_empty() {
        return Err(PosError::msg("Username is required."));
    }
    if password.len() < MIN_PASSWORD_LEN {
        return Err(PosError::msg(format!(
            "Password must be at least {MIN_PASSWORD_LEN} characters."
        )));
    }
    if password != password_confirm {
        return Err(PosError::msg("Password confirmation does not match."));
    }
    Ok(())
}

/// Authenticate, import the store catalog and inventory, register this device,
/// then persist its initial server-event cursor and initialized state.
pub fn complete_onboarding(
    conn: &mut Connection,
    store_code: &str,
    username: &str,
    password: &str,
    password_confirm: &str,
) -> PosResult<TerminalSettings> {
    if get_setting(conn, "initialized")? == "1" {
        return Err(PosError::msg("This terminal is already initialized."));
    }

    validate(store_code, username, password, password_confirm)?;
    let password_hash = hash_password(password)?;
    let api_url = get_setting(conn, "api_url")?;
    if api_url.trim().is_empty() {
        return Err(PosError::msg("API URL is not configured."));
    }

    let token = sync::login(&api_url, username.trim(), password)?;
    let store = if sync::is_storage_token(store_code) {
        sync::storage_bound_store()
    } else {
        sync::resolve_store_by_code(&api_url, &token, store_code.trim())?
    };
    let imported = sync::import_catalog(conn, &api_url, &token, &store.id)?;
    let mut device_id = get_setting(conn, "device_id")?;
    if device_id.is_empty() {
        device_id = format!("pos-{}", uuid::Uuid::new_v4());
    }
    let (device_secret, latest_seq) =
        sync::register_device_for_onboarding(&api_url, &token, &store.id, &device_id)?;

    set_setting(conn, "auth_token", &token)?;
    set_setting(conn, "username", username.trim())?;
    set_setting(conn, "cashier_name", username.trim())?;
    set_setting(conn, "store_name", &store.name)?;
    set_setting(conn, "store_id", &store.id)?;
    set_setting(conn, "store_code", &store.code)?;
    set_setting(conn, "device_id", &device_id)?;
    set_setting(conn, "device_secret", &device_secret)?;
    set_setting(conn, "last_applied_seq", &latest_seq.to_string())?;
    set_setting(conn, "password_hash", &password_hash)?;
    set_setting(conn, "initialized", "1")?;

    log_action(
        conn,
        "ONBOARDING_COMPLETE",
        &json!({
            "store_name": store.name,
            "store_id": store.id,
            "store_code": store.code,
            "username": username.trim(),
            "catalog_imported": imported,
            "last_applied_seq": latest_seq,
        }),
    )?;

    let mut settings = crate::db::load_settings(conn)?;
    settings.auth_token.clear();
    Ok(settings)
}

/// Unbind this terminal so onboarding can enroll a different store.
/// Local receipts stay; unsynced events must be flushed first so they are not
/// replayed against the next location.
pub fn logout_for_store_change(conn: &Connection) -> PosResult<TerminalSettings> {
    let pending: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pending_sync_events
         WHERE status IN ('PENDING', 'EXPORTED')",
        [],
        |row| row.get(0),
    )?;
    if pending > 0 {
        return Err(PosError::msg(format!(
            "Sync {pending} pending event(s) before changing store."
        )));
    }

    let previous_store = get_setting(conn, "store_code")?;
    let previous_store_id = get_setting(conn, "store_id")?;

    conn.execute("DELETE FROM cart_items", [])?;
    conn.execute("UPDATE store_inventory SET quantity_on_hand = 0", [])?;
    conn.execute(
        "DELETE FROM sync_export_batches WHERE applied_at IS NULL",
        [],
    )?;

    set_setting(conn, "auth_token", "")?;
    set_setting(conn, "store_id", "")?;
    set_setting(conn, "store_code", "")?;
    set_setting(conn, "store_name", "")?;
    set_setting(conn, "username", "")?;
    set_setting(conn, "cashier_name", "POS Cashier")?;
    set_setting(conn, "password_hash", "")?;
    set_setting(conn, "device_secret", "")?;
    set_setting(conn, "last_applied_seq", "0")?;
    set_setting(conn, "last_synced_at", "")?;
    set_setting(conn, "last_sync_error", "")?;
    set_setting(conn, "active_sync_export", "")?;
    set_setting(conn, "initialized", "0")?;

    log_action(
        conn,
        "STORE_UNBOUND",
        &json!({
            "previous_store_id": previous_store_id,
            "previous_store_code": previous_store,
        }),
    )?;

    let mut settings = crate::db::load_settings(conn)?;
    settings.auth_token.clear();
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             CREATE TABLE cart_items (
                 variant_id TEXT PRIMARY KEY,
                 quantity INTEGER NOT NULL,
                 unit_price TEXT NOT NULL,
                 discount_amount TEXT NOT NULL DEFAULT '0.00'
             );
             CREATE TABLE store_inventory (
                 variant_id TEXT PRIMARY KEY,
                 quantity_on_hand INTEGER NOT NULL DEFAULT 0,
                 updated_at TEXT
             );
             CREATE TABLE pending_sync_events (
                 event_id TEXT PRIMARY KEY,
                 event_type TEXT NOT NULL,
                 payload_json TEXT NOT NULL,
                 status TEXT NOT NULL DEFAULT 'PENDING',
                 last_error TEXT,
                 created_at TEXT NOT NULL
             );
             CREATE TABLE sync_export_batches (
                 batch_id TEXT PRIMARY KEY,
                 export_json TEXT NOT NULL,
                 created_at TEXT NOT NULL,
                 applied_at TEXT
             );
             CREATE TABLE action_logs (
                 event_id TEXT PRIMARY KEY,
                 action TEXT NOT NULL,
                 payload_json TEXT NOT NULL,
                 status TEXT NOT NULL,
                 created_at TEXT NOT NULL
             );
             INSERT INTO settings (key, value) VALUES
                 ('api_url', 'http://localhost:8001'),
                 ('store_id', '12'),
                 ('store_code', 'SUMMIT-01'),
                 ('store_name', 'Summit'),
                 ('auth_token', 'tok'),
                 ('username', 'cashier'),
                 ('cashier_name', 'cashier'),
                 ('last_applied_seq', '56'),
                 ('last_synced_at', 'now'),
                 ('last_sync_error', ''),
                 ('device_id', 'pos-1'),
                 ('device_secret', 'secret'),
                 ('active_sync_export', '{}'),
                 ('initialized', '1'),
                 ('password_hash', 'hash');
             INSERT INTO store_inventory VALUES ('v1', 9, 'now');
             INSERT INTO cart_items VALUES ('v1', 1, '10.00', '0.00');",
        )
        .unwrap();
        conn
    }

    #[test]
    fn logout_clears_store_binding_for_reenroll() {
        let conn = memory_db();
        let settings = logout_for_store_change(&conn).unwrap();
        assert!(!settings.initialized);
        assert!(!settings.has_token);
        assert!(settings.store_id.is_empty());
        assert!(settings.store_code.is_empty());
        assert_eq!(get_setting(&conn, "initialized").unwrap(), "0");
        assert_eq!(get_setting(&conn, "last_applied_seq").unwrap(), "0");
        assert_eq!(get_setting(&conn, "device_id").unwrap(), "pos-1");
        let qty: i64 = conn
            .query_row(
                "SELECT quantity_on_hand FROM store_inventory WHERE variant_id = 'v1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(qty, 0);
        let cart: i64 = conn
            .query_row("SELECT COUNT(*) FROM cart_items", [], |row| row.get(0))
            .unwrap();
        assert_eq!(cart, 0);
    }

    #[test]
    fn logout_blocks_when_events_are_unpushed() {
        let conn = memory_db();
        conn.execute(
            "INSERT INTO pending_sync_events
             (event_id, event_type, payload_json, status, last_error, created_at)
             VALUES ('e1', 'SALE_CREATED', '{}', 'PENDING', '', 'now')",
            [],
        )
        .unwrap();
        let err = logout_for_store_change(&conn).unwrap_err();
        assert!(err.to_string().contains("pending event"));
        assert_eq!(get_setting(&conn, "initialized").unwrap(), "1");
        assert_eq!(get_setting(&conn, "store_code").unwrap(), "SUMMIT-01");
    }
}
