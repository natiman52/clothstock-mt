CREATE TABLE IF NOT EXISTS staff_users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'worker',
    is_active INTEGER NOT NULL DEFAULT 1,
    is_staff INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS staff_store_assignments (
    user_id INTEGER NOT NULL,
    store_id INTEGER NOT NULL,
    store_code TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, store_id)
);
