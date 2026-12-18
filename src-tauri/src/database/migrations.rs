use rusqlite::Connection;

use crate::errors::AppError;

pub const CURRENT_SCHEMA_VERSION: i32 = 1;

/// Phase 1 foundational SQLite schema.
///
/// Security architecture:
/// - `accounts` stores ONLY non-sensitive metadata (`username`, `display_name`, `roblox_user_id`,
///   `group_id`, `status`) and an opaque `credential_ref` identifier intended to map to Windows
///   Credential Manager / DPAPI protected storage in future phases.
/// - Zero plaintext passwords, session tokens, or cookies are stored in SQLite.
const MIGRATION_V1_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_preferences (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS account_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    color_hex TEXT NOT NULL DEFAULT '#8B35E8',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT,
    roblox_user_id INTEGER UNIQUE,
    group_id TEXT,
    status TEXT NOT NULL DEFAULT 'idle',
    credential_ref TEXT,
    notes TEXT,
    last_used_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (group_id) REFERENCES account_groups(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    place_id INTEGER NOT NULL UNIQUE,
    universe_id INTEGER,
    name TEXT NOT NULL,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS private_servers (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    name TEXT NOT NULL,
    access_code_ref TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_group_id ON accounts(group_id);
CREATE INDEX IF NOT EXISTS idx_private_servers_game_id ON private_servers(game_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_level ON activity_logs(level);
"#;

const DEFAULT_PREFERENCES: &[(&str, &str)] = &[
    ("process_poll_interval_ms", "5000"),
    ("log_retention_limit", "250"),
    ("confirm_on_close", "true"),
    ("auto_scan_processes", "true"),
];

pub fn run_migrations(conn: &mut Connection) -> Result<(), AppError> {
    let tx = conn.transaction()?;

    tx.execute_batch(MIGRATION_V1_SQL)?;

    let already_applied: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
            [CURRENT_SCHEMA_VERSION],
            |row| row.get(0),
        )
        .unwrap_or(false);

    if !already_applied {
        let now = chrono::Utc::now().to_rfc3339();
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            rusqlite::params![CURRENT_SCHEMA_VERSION, &now],
        )?;

        for (key, value) in DEFAULT_PREFERENCES {
            tx.execute(
                "INSERT OR IGNORE INTO app_preferences (key, value, updated_at) VALUES (?1, ?2, ?3)",
                rusqlite::params![key, value, &now],
            )?;
        }
    }

    tx.commit()?;
    Ok(())
}
