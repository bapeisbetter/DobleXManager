use rusqlite::{params, Connection};

use crate::errors::AppError;

pub const CURRENT_SCHEMA_VERSION: i32 = 4;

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

const MIGRATION_V4_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    level TEXT NOT NULL CHECK (level IN ('info', 'success', 'warning', 'error')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_read_created
    ON notifications(is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS backup_history (
    id TEXT PRIMARY KEY,
    file_path TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 4,
    created_at TEXT NOT NULL
);
"#;

pub const DEFAULT_PREFERENCES: &[(&str, &str)] = &[
    ("theme", "dark"),
    ("density", "comfortable"),
    ("language", "es"),
    ("accent_color", "#8B35E8"),
    ("animations_enabled", "true"),
    ("start_with_windows", "false"),
    ("minimize_to_tray", "false"),
    ("auto_scan_processes", "true"),
    ("process_poll_interval_ms", "3000"),
    ("process_idle_interval_ms", "12000"),
    ("idle_poll_interval_ms", "12000"),
    ("pause_when_minimized", "true"),
    ("pause_monitor_when_minimized", "true"),
    ("metrics_history_limit", "120"),
    ("confirm_on_close", "true"),
    ("notifications_enabled", "true"),
    ("notify_process_changes", "true"),
    ("muted_notification_categories", ""),
    ("log_retention_days", "30"),
    ("log_retention_limit", "300"),
    ("update_channel", "stable"),
    ("oauth_client_id", ""),
    ("oauth_redirect_port", "38451"),
    ("oauth_scopes", "openid profile"),
];

fn has_column(conn: &Connection, table: &str, column: &str) -> Result<bool, AppError> {
    let pragma = match table {
        "accounts" => "PRAGMA table_info(accounts)",
        "account_groups" => "PRAGMA table_info(account_groups)",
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

    let v4_applied: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = 4)",
            [],
            |row| row.get(0),
        )
        .unwrap_or(false);

    if !v4_applied {
        tx.execute_batch(MIGRATION_V4_SQL)?;

        let account_cols = [
            ("profile_url", "TEXT"),
            ("tags_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("is_favorite", "INTEGER NOT NULL DEFAULT 0"),
            ("oauth_state", "TEXT NOT NULL DEFAULT 'local_only'"),
            ("oauth_scopes", "TEXT"),
            ("oauth_expires_at", "TEXT"),
            ("oauth_subject", "TEXT"),
            ("account_created_at", "TEXT"),
            ("oauth_last_error", "TEXT"),
        ];
        for (col, col_def) in account_cols {
            if !has_column(&tx, "accounts", col)? {
                let stmt = format!("ALTER TABLE accounts ADD COLUMN {} {}", col, col_def);
                tx.execute(&stmt, [])?;
            }
        }

        if !has_column(&tx, "account_groups", "description")? {
            tx.execute("ALTER TABLE account_groups ADD COLUMN description TEXT", [])?;
        }
        if !has_column(&tx, "account_groups", "icon")? {
            tx.execute(
                "ALTER TABLE account_groups ADD COLUMN icon TEXT NOT NULL DEFAULT 'folder'",
                [],
            )?;
        }

        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?1)",
            params![&now],
        )?;
    }

    for (key, value) in DEFAULT_PREFERENCES {
        tx.execute(
            "INSERT OR IGNORE INTO app_preferences (key, value, updated_at) VALUES (?1, ?2, ?3)",
            params![key, value, &now],
        )?;
    }

    tx.commit()?;
    Ok(())
}
