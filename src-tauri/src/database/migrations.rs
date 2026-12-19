use rusqlite::{params, Connection};

use crate::errors::AppError;

pub const CURRENT_SCHEMA_VERSION: i32 = 3;

/// Foundational SQLite schema (v1 -> v2 -> v3).
///
/// Security architecture:
/// - `accounts` stores ONLY non-sensitive metadata (`username`, `display_name`, `roblox_user_id`,
///   `group_id`, `status`, `notes`) and an optional opaque `credential_ref` reserved strictly
///   for legitimate OAuth 2.0 tokens stored via Windows DPAPI.
/// - Zero plaintext passwords, session tokens, or `.ROBLOSECURITY` cookies are ever stored.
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

const MIGRATION_V3_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS workspace_profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    expected_windows INTEGER NOT NULL DEFAULT 2,
    layout_mode TEXT NOT NULL DEFAULT 'grid',
    cols INTEGER,
    rows INTEGER,
    monitor_index INTEGER,
    span_all_monitors INTEGER NOT NULL DEFAULT 0,
    gap INTEGER NOT NULL DEFAULT 8,
    margin INTEGER NOT NULL DEFAULT 8,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_category ON activity_logs(category);
"#;

pub const DEFAULT_PREFERENCES: &[(&str, &str)] = &[
    ("process_poll_interval_ms", "5000"),
    ("idle_poll_interval_ms", "15000"),
    ("pause_monitor_when_minimized", "true"),
    ("metrics_history_limit", "60"),
    ("log_retention_limit", "250"),
    ("confirm_on_close", "true"),
    ("auto_scan_processes", "true"),
    ("notifications_enabled", "true"),
    ("notify_process_events", "true"),
    ("notify_errors", "true"),
    ("compact_mode", "false"),
    ("reduced_motion", "false"),
    ("check_updates_reminder", "true"),
];

fn has_column(conn: &Connection, table: &str, column: &str) -> Result<bool, AppError> {
    let pragma = match table {
        "accounts" => "PRAGMA table_info(accounts)",
        "games" => "PRAGMA table_info(games)",
        _ => return Ok(false),
    };
    let mut stmt = conn.prepare(pragma)?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let name: String = row.get(1)?;
        if name.eq_ignore_ascii_case(column) {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn run_migrations(conn: &mut Connection) -> Result<(), AppError> {
    let tx = conn.transaction()?;

    tx.execute_batch(MIGRATION_V1_SQL)?;

    let v1_applied: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = 1)",
            [],
            |row| row.get(0),
        )
        .unwrap_or(false);

    let now = chrono::Utc::now().to_rfc3339();
    if !v1_applied {
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            params![&now],
        )?;
    }

    let v2_applied: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = 2)",
            [],
            |row| row.get(0),
        )
        .unwrap_or(false);

    if !v2_applied {
        if !has_column(&tx, "accounts", "avatar_url")? {
            tx.execute("ALTER TABLE accounts ADD COLUMN avatar_url TEXT", [])?;
        }
        if !has_column(&tx, "accounts", "last_verified_at")? {
            tx.execute("ALTER TABLE accounts ADD COLUMN last_verified_at TEXT", [])?;
        }
        if !has_column(&tx, "games", "thumbnail_url")? {
            tx.execute("ALTER TABLE games ADD COLUMN thumbnail_url TEXT", [])?;
        }
        if !has_column(&tx, "games", "last_played_at")? {
            tx.execute("ALTER TABLE games ADD COLUMN last_played_at TEXT", [])?;
        }

        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?1)",
            params![&now],
        )?;
    }

    let v3_applied: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = 3)",
            [],
            |row| row.get(0),
        )
        .unwrap_or(false);

    if !v3_applied {
        tx.execute_batch(MIGRATION_V3_SQL)?;
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?1)",
            params![&now],
        )?;
    }

    // Ensure all default preferences exist without overwriting user-configured values.
    for (key, value) in DEFAULT_PREFERENCES {
        tx.execute(
            "INSERT OR IGNORE INTO app_preferences (key, value, updated_at) VALUES (?1, ?2, ?3)",
            params![key, value, &now],
        )?;
    }

    tx.commit()?;
    Ok(())
}
