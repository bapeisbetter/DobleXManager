use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::errors::AppError;
use crate::modules::logging::sanitize_log_message;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityCounts {
    pub accounts: u64,
    pub groups: u64,
    pub games: u64,
    pub private_servers: u64,
    pub workspace_profiles: u64,
    pub activity_logs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceProfile {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub expected_windows: i64,
    pub layout_mode: String,
    pub cols: Option<i64>,
    pub rows: Option<i64>,
    pub monitor_index: Option<i64>,
    pub span_all_monitors: bool,
    pub gap: i64,
    pub margin: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityLogEntry {
    pub id: String,
    pub level: String,
    pub category: String,
    pub message: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPreference {
    pub key: String,
    pub value: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountGroup {
    pub id: String,
    pub name: String,
    pub color_hex: String,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountRecord {
    pub id: String,
    pub username: String,
    pub display_name: Option<String>,
    pub roblox_user_id: Option<i64>,
    pub group_id: Option<String>,
    pub status: String,
    pub has_credential: bool,
    #[serde(skip_serializing)]
    pub credential_ref: Option<String>,
    pub notes: Option<String>,
    pub avatar_url: Option<String>,
    pub last_verified_at: Option<String>,
    pub last_used_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameRecord {
    pub id: String,
    pub place_id: i64,
    pub universe_id: Option<i64>,
    pub name: String,
    pub is_favorite: bool,
    pub thumbnail_url: Option<String>,
    pub last_played_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivateServerRecord {
    pub id: String,
    pub game_id: String,
    pub game_name: Option<String>,
    pub place_id: Option<i64>,
    pub name: String,
    pub access_code_ref: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
}

fn validate_hex_color(color: &str) -> Result<String, AppError> {
    let trimmed = color.trim();
    if trimmed.len() == 7
        && trimmed.starts_with('#')
        && trimmed.chars().skip(1).all(|c| c.is_ascii_hexdigit())
    {
        Ok(trimmed.to_ascii_uppercase())
    } else {
        Err(AppError::Validation(
            "El color debe tener formato hexadecimal #RRGGBB".into(),
        ))
    }
}

fn validate_non_empty(value: &str, field: &str, max_len: usize) -> Result<String, AppError> {
    let clean = value.trim();
    if clean.is_empty() || clean.chars().count() > max_len {
        return Err(AppError::Validation(format!(
            "{} debe tener entre 1 y {} caracteres",
            field, max_len
        )));
    }
    Ok(clean.to_string())
}

fn clean_optional_text(value: Option<&str>, max_len: usize) -> Option<String> {
    value.and_then(|raw| {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.chars().take(max_len).collect())
        }
    })
}

pub fn query_entity_counts(conn: &Connection) -> Result<EntityCounts, AppError> {
    conn.query_row(
        "SELECT
            (SELECT COUNT(*) FROM accounts),
            (SELECT COUNT(*) FROM account_groups),
            (SELECT COUNT(*) FROM games),
            (SELECT COUNT(*) FROM private_servers),
            (SELECT COUNT(*) FROM workspace_profiles),
            (SELECT COUNT(*) FROM activity_logs)",
        [],
        |row| {
            let accounts: i64 = row.get(0)?;
            let groups: i64 = row.get(1)?;
            let games: i64 = row.get(2)?;
            let private_servers: i64 = row.get(3)?;
            let workspace_profiles: i64 = row.get(4)?;
            let activity_logs: i64 = row.get(5)?;

            Ok(EntityCounts {
                accounts: accounts.max(0) as u64,
                groups: groups.max(0) as u64,
                games: games.max(0) as u64,
                private_servers: private_servers.max(0) as u64,
                workspace_profiles: workspace_profiles.max(0) as u64,
                activity_logs: activity_logs.max(0) as u64,
            })
        },
    )
    .map_err(AppError::from)
}

pub fn health_check(conn: &Connection) -> Result<bool, AppError> {
    let val: i64 = conn.query_row("SELECT 1", [], |row| row.get(0))?;
    Ok(val == 1)
}

/* ============================================================================
   ACTIVITY LOGS & PREFERENCES (Phase 1 — Preserved Intact)
   ============================================================================ */

pub fn insert_activity_log(
    conn: &mut Connection,
    level: &str,
    category: &str,
    message: &str,
) -> Result<ActivityLogEntry, AppError> {
    let normalized_level = match level.trim().to_ascii_lowercase().as_str() {
        "info" => "info",
        "warn" => "warn",
        "error" => "error",
        _ => {
            return Err(AppError::Validation(
                "Nivel de registro inválido; se permite: info, warn, error".into(),
            ))
        }
    };

    let clean_category = validate_non_empty(category, "La categoría del registro", 48)?;
    let sanitized_message = sanitize_log_message(message);
    if sanitized_message.is_empty() {
        return Err(AppError::Validation(
            "El mensaje de actividad no puede estar vacío".into(),
        ));
    }

    let entry = ActivityLogEntry {
        id: Uuid::new_v4().to_string(),
        level: normalized_level.to_string(),
        category: clean_category,
        message: sanitized_message,
        created_at: Utc::now().to_rfc3339(),
    };

    let tx = conn.transaction()?;

    tx.execute(
        "INSERT INTO activity_logs (id, level, category, message, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            &entry.id,
            &entry.level,
            &entry.category,
            &entry.message,
            &entry.created_at
        ],
    )?;

    let retention_limit: i64 = tx
        .query_row(
            "SELECT value FROM app_preferences WHERE key = 'log_retention_limit'",
            [],
            |row| row.get::<_, String>(0),
        )
        .ok()
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(250)
        .clamp(50, 2000);

    tx.execute(
        "DELETE FROM activity_logs
         WHERE id NOT IN (
             SELECT id FROM activity_logs
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?1
         )",
        params![retention_limit],
    )?;

    tx.commit()?;

    Ok(entry)
}

pub fn query_activity_logs(
    conn: &Connection,
    level: Option<&str>,
    limit: usize,
) -> Result<Vec<ActivityLogEntry>, AppError> {
    let bounded_limit = limit.clamp(1, 500) as i64;

    let mut entries = Vec::new();
    if let Some(lvl) = level {
        let normalized = lvl.trim().to_ascii_lowercase();
        if !matches!(normalized.as_str(), "info" | "warn" | "error") {
            return Err(AppError::Validation(
                "Filtro de nivel inválido; use info, warn o error".into(),
            ));
        }

        let mut stmt = conn.prepare(
            "SELECT id, level, category, message, created_at
             FROM activity_logs
             WHERE level = ?1
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![normalized, bounded_limit], |row| {
            Ok(ActivityLogEntry {
                id: row.get(0)?,
                level: row.get(1)?,
                category: row.get(2)?,
                message: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?;
        for row in rows {
            entries.push(row?);
        }
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, level, category, message, created_at
             FROM activity_logs
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![bounded_limit], |row| {
            Ok(ActivityLogEntry {
                id: row.get(0)?,
                level: row.get(1)?,
                category: row.get(2)?,
                message: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?;
        for row in rows {
            entries.push(row?);
        }
    }

    Ok(entries)
}

pub fn delete_all_activity_logs(conn: &Connection) -> Result<usize, AppError> {
    let deleted = conn.execute("DELETE FROM activity_logs", [])?;
    Ok(deleted)
}

pub fn query_preferences(conn: &Connection) -> Result<Vec<AppPreference>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT key, value, updated_at FROM app_preferences ORDER BY key ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(AppPreference {
            key: row.get(0)?,
            value: row.get(1)?,
            updated_at: row.get(2)?,
        })
    })?;

    let mut prefs = Vec::new();
    for row in rows {
        prefs.push(row?);
    }
    Ok(prefs)
}

pub fn query_preference_value(conn: &Connection, key: &str) -> Result<Option<String>, AppError> {
    let mut stmt = conn.prepare("SELECT value FROM app_preferences WHERE key = ?1")?;
    let mut rows = stmt.query(params![key])?;
    if let Some(row) = rows.next()? {
        Ok(Some(row.get(0)?))
    } else {
        Ok(None)
    }
}

pub fn upsert_preference(
    conn: &Connection,
    key: &str,
    value: &str,
) -> Result<AppPreference, AppError> {
    let clean_key = key.trim();
    let clean_value = value.trim();

    validate_preference(clean_key, clean_value)?;

    let updated_at = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO app_preferences (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![clean_key, clean_value, &updated_at],
    )?;

    Ok(AppPreference {
        key: clean_key.to_string(),
        value: clean_value.to_string(),
        updated_at,
    })
}

fn validate_preference(key: &str, value: &str) -> Result<(), AppError> {
    match key {
        "process_poll_interval_ms" => {
            let parsed = value.parse::<u64>().map_err(|_| {
                AppError::Validation("process_poll_interval_ms debe ser un entero positivo".into())
            })?;
            if !(2_000..=60_000).contains(&parsed) {
                return Err(AppError::Validation(
                    "process_poll_interval_ms debe estar entre 2000 y 60000 ms".into(),
                ));
            }
            Ok(())
        }
        "idle_poll_interval_ms" => {
            let parsed = value.parse::<u64>().map_err(|_| {
                AppError::Validation("idle_poll_interval_ms debe ser un entero positivo".into())
            })?;
            if !(5_000..=120_000).contains(&parsed) {
                return Err(AppError::Validation(
                    "idle_poll_interval_ms debe estar entre 5000 y 120000 ms".into(),
                ));
            }
            Ok(())
        }
        "metrics_history_limit" => {
            let parsed = value.parse::<u64>().map_err(|_| {
                AppError::Validation("metrics_history_limit debe ser un entero positivo".into())
            })?;
            if !(20..=300).contains(&parsed) {
                return Err(AppError::Validation(
                    "metrics_history_limit debe estar entre 20 y 300 muestras".into(),
                ));
            }
            Ok(())
        }
        "log_retention_limit" => {
            let parsed = value.parse::<u64>().map_err(|_| {
                AppError::Validation("log_retention_limit debe ser un entero positivo".into())
            })?;
            if !(50..=2_000).contains(&parsed) {
                return Err(AppError::Validation(
                    "log_retention_limit debe estar entre 50 y 2000 registros".into(),
                ));
            }
            Ok(())
        }
        "confirm_on_close"
        | "auto_scan_processes"
        | "pause_monitor_when_minimized"
        | "notifications_enabled"
        | "notify_process_events"
        | "notify_errors"
        | "compact_mode"
        | "reduced_motion"
        | "check_updates_reminder" => {
            if value == "true" || value == "false" {
                Ok(())
            } else {
                Err(AppError::Validation(format!(
                    "{} debe ser 'true' o 'false'",
                    key
                )))
            }
        }
        _ => Err(AppError::Validation(format!(
            "Preferencia desconocida o no editable: {}",
            key
        ))),
    }
}

pub fn reset_default_preferences(conn: &mut Connection) -> Result<Vec<AppPreference>, AppError> {
    let tx = conn.transaction()?;
    let now = Utc::now().to_rfc3339();
    for (key, value) in crate::database::migrations::DEFAULT_PREFERENCES {
        tx.execute(
            "INSERT INTO app_preferences (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![key, value, &now],
        )?;
    }
    tx.commit()?;
    query_preferences(conn)
}

#[allow(clippy::too_many_arguments)]
pub fn insert_account_profile(
    conn: &Connection,
    username: &str,
    display_name: Option<&str>,
    roblox_user_id: Option<i64>,
    avatar_url: Option<&str>,
    group_id: Option<&str>,
    status: Option<&str>,
    notes: Option<&str>,
) -> Result<AccountRecord, AppError> {
    let clean_username = validate_non_empty(username, "El nombre de usuario", 64)?;
    let clean_display = clean_optional_text(display_name, 80);
    let clean_avatar = clean_optional_text(avatar_url, 500);
    let clean_notes = clean_optional_text(notes, 400);
    let clean_group = clean_optional_text(group_id, 64);
    let clean_status = status
        .map(str::trim)
        .filter(|s| matches!(*s, "idle" | "active" | "favorite" | "archived" | "oauth_connected"))
        .unwrap_or("idle")
        .to_string();
    let now = Utc::now().to_rfc3339();
    let id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO accounts (
            id, username, display_name, roblox_user_id, group_id, status,
            credential_ref, notes, avatar_url, last_verified_at, last_used_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8, NULL, NULL, ?9, ?9)",
        params![
            &id,
            &clean_username,
            &clean_display,
            roblox_user_id,
            &clean_group,
            &clean_status,
            &clean_notes,
            &clean_avatar,
            &now,
        ],
    )?;

    query_account_by_id(conn, &id)?
        .ok_or_else(|| AppError::Internal("No se pudo recuperar el perfil recién creado".into()))
}

pub fn query_workspace_profiles(conn: &Connection) -> Result<Vec<WorkspaceProfile>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, description, expected_windows, layout_mode, cols, rows,
                monitor_index, span_all_monitors, gap, margin, created_at, updated_at
         FROM workspace_profiles
         ORDER BY name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        let span: i64 = row.get(8)?;
        Ok(WorkspaceProfile {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            expected_windows: row.get(3)?,
            layout_mode: row.get(4)?,
            cols: row.get(5)?,
            rows: row.get(6)?,
            monitor_index: row.get(7)?,
            span_all_monitors: span != 0,
            gap: row.get(9)?,
            margin: row.get(10)?,
            created_at: row.get(11)?,
            updated_at: row.get(12)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[allow(clippy::too_many_arguments)]
pub fn insert_workspace_profile(
    conn: &Connection,
    name: &str,
    description: Option<&str>,
    expected_windows: i64,
    layout_mode: &str,
    cols: Option<i64>,
    rows: Option<i64>,
    monitor_index: Option<i64>,
    span_all_monitors: bool,
    gap: i64,
    margin: i64,
) -> Result<WorkspaceProfile, AppError> {
    let clean_name = validate_non_empty(name, "El nombre del perfil de workspace", 64)?;
    let clean_desc = clean_optional_text(description, 240);
    let safe_expected = expected_windows.clamp(1, 24);
    let clean_mode = match layout_mode.trim() {
        "grid" | "horizontal" | "vertical" | "custom" => layout_mode.trim().to_string(),
        _ => "grid".to_string(),
    };
    let safe_cols = cols.map(|c| c.clamp(1, 8));
    let safe_rows = rows.map(|r| r.clamp(1, 8));
    let safe_mon = monitor_index.map(|m| m.clamp(0, 16));
    let safe_gap = gap.clamp(0, 64);
    let safe_margin = margin.clamp(0, 128);
    let now = Utc::now().to_rfc3339();
    let id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO workspace_profiles (
            id, name, description, expected_windows, layout_mode, cols, rows,
            monitor_index, span_all_monitors, gap, margin, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        params![
            &id,
            &clean_name,
            &clean_desc,
            safe_expected,
            &clean_mode,
            safe_cols,
            safe_rows,
            safe_mon,
            if span_all_monitors { 1i64 } else { 0i64 },
            safe_gap,
            safe_margin,
            &now,
        ],
    )?;

    Ok(WorkspaceProfile {
        id,
        name: clean_name,
        description: clean_desc,
        expected_windows: safe_expected,
        layout_mode: clean_mode,
        cols: safe_cols,
        rows: safe_rows,
        monitor_index: safe_mon,
        span_all_monitors,
        gap: safe_gap,
        margin: safe_margin,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn delete_workspace_profile(conn: &Connection, id: &str) -> Result<bool, AppError> {
    let deleted = conn.execute("DELETE FROM workspace_profiles WHERE id = ?1", params![id])?;
    Ok(deleted > 0)
}

pub fn create_consistent_backup(
    conn: &Connection,
    backup_path: &std::path::Path,
) -> Result<String, AppError> {
    if let Some(parent) = backup_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    if backup_path.exists() {
        let _ = std::fs::remove_file(backup_path);
    }
    let path_str = backup_path.to_string_lossy().to_string();
    conn.execute("VACUUM INTO ?1", params![&path_str])?;
    Ok(path_str)
}

/* ============================================================================
   ACCOUNT GROUPS CRUD
   ============================================================================ */

pub fn query_account_groups(conn: &Connection) -> Result<Vec<AccountGroup>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, color_hex, sort_order, created_at
         FROM account_groups
         ORDER BY sort_order ASC, name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(AccountGroup {
            id: row.get(0)?,
            name: row.get(1)?,
            color_hex: row.get(2)?,
            sort_order: row.get(3)?,
            created_at: row.get(4)?,
        })
    })?;
    let mut items = Vec::new();
    for row in rows {
        items.push(row?);
    }
    Ok(items)
}

pub fn insert_account_group(
    conn: &Connection,
    name: &str,
    color_hex: &str,
) -> Result<AccountGroup, AppError> {
    let clean_name = validate_non_empty(name, "El nombre del grupo", 48)?;
    let clean_color = validate_hex_color(color_hex)?;
    let next_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM account_groups",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    let group = AccountGroup {
        id: Uuid::new_v4().to_string(),
        name: clean_name,
        color_hex: clean_color,
        sort_order: next_order,
        created_at: Utc::now().to_rfc3339(),
    };

    conn.execute(
        "INSERT INTO account_groups (id, name, color_hex, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            &group.id,
            &group.name,
            &group.color_hex,
            group.sort_order,
            &group.created_at
        ],
    )?;

    Ok(group)
}

pub fn update_account_group(
    conn: &Connection,
    id: &str,
    name: &str,
    color_hex: &str,
) -> Result<AccountGroup, AppError> {
    let clean_name = validate_non_empty(name, "El nombre del grupo", 48)?;
    let clean_color = validate_hex_color(color_hex)?;

    let changed = conn.execute(
        "UPDATE account_groups SET name = ?1, color_hex = ?2 WHERE id = ?3",
        params![&clean_name, &clean_color, id.trim()],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("Grupo de cuentas no encontrado".into()));
    }

    conn.query_row(
        "SELECT id, name, color_hex, sort_order, created_at FROM account_groups WHERE id = ?1",
        params![id.trim()],
        |row| {
            Ok(AccountGroup {
                id: row.get(0)?,
                name: row.get(1)?,
                color_hex: row.get(2)?,
                sort_order: row.get(3)?,
                created_at: row.get(4)?,
            })
        },
    )
    .map_err(AppError::from)
}

pub fn delete_account_group(conn: &Connection, id: &str) -> Result<bool, AppError> {
    let deleted = conn.execute("DELETE FROM account_groups WHERE id = ?1", params![id.trim()])?;
    Ok(deleted > 0)
}

/* ============================================================================
   ACCOUNTS CRUD (Zero secrets in SQLite — only opaque `credential_ref`)
   ============================================================================ */

fn map_account_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AccountRecord> {
    let credential_ref: Option<String> = row.get(6)?;
    let has_credential = credential_ref
        .as_deref()
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);
    Ok(AccountRecord {
        id: row.get(0)?,
        username: row.get(1)?,
        display_name: row.get(2)?,
        roblox_user_id: row.get(3)?,
        group_id: row.get(4)?,
        status: row.get(5)?,
        has_credential,
        credential_ref,
        notes: row.get(7)?,
        avatar_url: row.get(8)?,
        last_verified_at: row.get(9)?,
        last_used_at: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

const ACCOUNT_SELECT_COLS: &str =
    "id, username, display_name, roblox_user_id, group_id, status, credential_ref, notes, avatar_url, last_verified_at, last_used_at, created_at, updated_at";

pub fn query_accounts(conn: &Connection) -> Result<Vec<AccountRecord>, AppError> {
    let sql = format!(
        "SELECT {} FROM accounts ORDER BY username COLLATE NOCASE ASC",
        ACCOUNT_SELECT_COLS
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], map_account_row)?;
    let mut list = Vec::new();
    for row in rows {
        list.push(row?);
    }
    Ok(list)
}

pub fn query_account_by_id(conn: &Connection, id: &str) -> Result<Option<AccountRecord>, AppError> {
    let sql = format!("SELECT {} FROM accounts WHERE id = ?1", ACCOUNT_SELECT_COLS);
    conn.query_row(&sql, params![id.trim()], map_account_row)
        .optional()
        .map_err(AppError::from)
}

pub fn query_account_by_roblox_id(
    conn: &Connection,
    roblox_user_id: i64,
) -> Result<Option<AccountRecord>, AppError> {
    let sql = format!(
        "SELECT {} FROM accounts WHERE roblox_user_id = ?1",
        ACCOUNT_SELECT_COLS
    );
    conn.query_row(&sql, params![roblox_user_id], map_account_row)
        .optional()
        .map_err(AppError::from)
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_authenticated_account(
    conn: &Connection,
    roblox_user_id: i64,
    username: &str,
    display_name: Option<&str>,
    avatar_url: Option<&str>,
    group_id: Option<&str>,
    notes: Option<&str>,
    credential_ref: &str,
) -> Result<AccountRecord, AppError> {
    if roblox_user_id <= 0 {
        return Err(AppError::Validation("roblox_user_id debe ser positivo".into()));
    }
    let clean_username = validate_non_empty(username, "El nombre de usuario", 64)?;
    let clean_display = clean_optional_text(display_name, 64);
    let clean_avatar = clean_optional_text(avatar_url, 512);
    let clean_group = clean_optional_text(group_id, 64);
    let clean_notes = clean_optional_text(notes, 300);
    let now = Utc::now().to_rfc3339();

    if let Some(existing) = query_account_by_roblox_id(conn, roblox_user_id)? {
        conn.execute(
            "UPDATE accounts
             SET username = ?1,
                 display_name = ?2,
                 avatar_url = COALESCE(?3, avatar_url),
                 group_id = COALESCE(?4, group_id),
                 notes = COALESCE(?5, notes),
                 credential_ref = ?6,
                 status = 'verified',
                 last_verified_at = ?7,
                 updated_at = ?7
             WHERE id = ?8",
            params![
                &clean_username,
                &clean_display,
                &clean_avatar,
                &clean_group,
                &clean_notes,
                credential_ref,
                &now,
                &existing.id
            ],
        )?;
        query_account_by_id(conn, &existing.id)?
            .ok_or_else(|| AppError::Internal("No se pudo recargar la cuenta actualizada".into()))
    } else {
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO accounts (
                id, username, display_name, roblox_user_id, group_id, status,
                credential_ref, notes, avatar_url, last_verified_at, last_used_at, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, 'verified', ?6, ?7, ?8, ?9, NULL, ?9, ?9)",
            params![
                &id,
                &clean_username,
                &clean_display,
                roblox_user_id,
                &clean_group,
                credential_ref,
                &clean_notes,
                &clean_avatar,
                &now
            ],
        )?;
        query_account_by_id(conn, &id)?
            .ok_or_else(|| AppError::Internal("No se pudo recargar la cuenta creada".into()))
    }
}

pub fn update_account(
    conn: &Connection,
    id: &str,
    display_name: Option<&str>,
    group_id: Option<&str>,
    status: Option<&str>,
    notes: Option<&str>,
) -> Result<AccountRecord, AppError> {
    let clean_display = clean_optional_text(display_name, 100);
    let clean_group = group_id.map(str::trim).filter(|g| !g.is_empty());
    let clean_notes = clean_optional_text(notes, 500);
    let clean_status = status
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("idle");
    let now = Utc::now().to_rfc3339();

    let updated = conn.execute(
        "UPDATE accounts
         SET display_name = COALESCE(?1, display_name),
             group_id = ?2,
             status = ?3,
             notes = ?4,
             updated_at = ?5
         WHERE id = ?6",
        params![clean_display, clean_group, clean_status, clean_notes, &now, id.trim()],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound("Cuenta no encontrada".into()));
    }
    query_account_by_id(conn, id)?
        .ok_or_else(|| AppError::NotFound("Cuenta no encontrada".into()))
}

pub fn update_account_metadata(
    conn: &Connection,
    id: &str,
    group_id: Option<&str>,
    notes: Option<&str>,
) -> Result<AccountRecord, AppError> {
    let clean_group = clean_optional_text(group_id, 64);
    let clean_notes = clean_optional_text(notes, 300);
    let now = Utc::now().to_rfc3339();

    let changed = conn.execute(
        "UPDATE accounts SET group_id = ?1, notes = ?2, updated_at = ?3 WHERE id = ?4",
        params![&clean_group, &clean_notes, &now, id.trim()],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("Cuenta no encontrada".into()));
    }

    query_account_by_id(conn, id)?
        .ok_or_else(|| AppError::NotFound("Cuenta no encontrada".into()))
}

pub fn update_account_verification(
    conn: &Connection,
    id: &str,
    status: &str,
    username: Option<&str>,
    display_name: Option<&str>,
    avatar_url: Option<&str>,
) -> Result<AccountRecord, AppError> {
    let normalized_status = match status.trim() {
        "verified" | "expired" | "locked" | "idle" => status.trim(),
        _ => {
            return Err(AppError::Validation(
                "Estado de cuenta inválido; use verified, expired, locked o idle".into(),
            ))
        }
    };
    let now = Utc::now().to_rfc3339();
    let verified_ts = if normalized_status == "verified" {
        Some(now.as_str())
    } else {
        None
    };

    let changed = conn.execute(
        "UPDATE accounts
         SET status = ?1,
             username = COALESCE(?2, username),
             display_name = COALESCE(?3, display_name),
             avatar_url = COALESCE(?4, avatar_url),
             last_verified_at = COALESCE(?5, last_verified_at),
             updated_at = ?6
         WHERE id = ?7",
        params![
            normalized_status,
            username.map(str::trim).filter(|s| !s.is_empty()),
            display_name.map(str::trim).filter(|s| !s.is_empty()),
            avatar_url.map(str::trim).filter(|s| !s.is_empty()),
            verified_ts,
            &now,
            id.trim()
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("Cuenta no encontrada".into()));
    }

    query_account_by_id(conn, id)?
        .ok_or_else(|| AppError::NotFound("Cuenta no encontrada".into()))
}

pub fn touch_account_last_used(conn: &Connection, id: &str) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE accounts SET last_used_at = ?1, updated_at = ?1 WHERE id = ?2",
        params![&now, id.trim()],
    )?;
    Ok(())
}

pub fn delete_account(conn: &Connection, id: &str) -> Result<Option<String>, AppError> {
    let cred_ref: Option<String> = conn
        .query_row(
            "SELECT credential_ref FROM accounts WHERE id = ?1",
            params![id.trim()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();

    let deleted = conn.execute("DELETE FROM accounts WHERE id = ?1", params![id.trim()])?;
    if deleted == 0 {
        return Err(AppError::NotFound("Cuenta no encontrada".into()));
    }
    Ok(cred_ref)
}

/* ============================================================================
   GAMES CRUD
   ============================================================================ */

fn map_game_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<GameRecord> {
    let fav: i64 = row.get(4)?;
    Ok(GameRecord {
        id: row.get(0)?,
        place_id: row.get(1)?,
        universe_id: row.get(2)?,
        name: row.get(3)?,
        is_favorite: fav != 0,
        thumbnail_url: row.get(5)?,
        last_played_at: row.get(6)?,
        created_at: row.get(7)?,
    })
}

pub fn query_games(conn: &Connection) -> Result<Vec<GameRecord>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, place_id, universe_id, name, is_favorite, thumbnail_url, last_played_at, created_at
         FROM games
         ORDER BY is_favorite DESC, name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map([], map_game_row)?;
    let mut list = Vec::new();
    for row in rows {
        list.push(row?);
    }
    Ok(list)
}

pub fn query_game_by_id(conn: &Connection, id: &str) -> Result<Option<GameRecord>, AppError> {
    conn.query_row(
        "SELECT id, place_id, universe_id, name, is_favorite, thumbnail_url, last_played_at, created_at
         FROM games WHERE id = ?1",
        params![id.trim()],
        map_game_row,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn insert_game(
    conn: &Connection,
    place_id: i64,
    universe_id: Option<i64>,
    name: &str,
    is_favorite: bool,
    thumbnail_url: Option<&str>,
) -> Result<GameRecord, AppError> {
    if place_id <= 0 {
        return Err(AppError::Validation("El Place ID debe ser un entero positivo".into()));
    }
    let clean_name = validate_non_empty(name, "El nombre del juego", 120)?;
    let clean_thumb = clean_optional_text(thumbnail_url, 512);
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO games (id, place_id, universe_id, name, is_favorite, thumbnail_url, last_played_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)",
        params![
            &id,
            place_id,
            universe_id,
            &clean_name,
            if is_favorite { 1 } else { 0 },
            &clean_thumb,
            &now
        ],
    )?;

    query_game_by_id(conn, &id)?
        .ok_or_else(|| AppError::Internal("No se pudo recargar el juego creado".into()))
}

pub fn update_game(
    conn: &Connection,
    id: &str,
    name: &str,
    is_favorite: bool,
) -> Result<GameRecord, AppError> {
    let clean_name = validate_non_empty(name, "El nombre del juego", 120)?;
    let changed = conn.execute(
        "UPDATE games SET name = ?1, is_favorite = ?2 WHERE id = ?3",
        params![&clean_name, if is_favorite { 1 } else { 0 }, id.trim()],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("Juego no encontrado".into()));
    }
    query_game_by_id(conn, id)?.ok_or_else(|| AppError::NotFound("Juego no encontrado".into()))
}

pub fn toggle_game_favorite(conn: &Connection, id: &str) -> Result<GameRecord, AppError> {
    let changed = conn.execute(
        "UPDATE games SET is_favorite = CASE WHEN is_favorite = 0 THEN 1 ELSE 0 END WHERE id = ?1",
        params![id.trim()],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("Juego no encontrado".into()));
    }
    query_game_by_id(conn, id)?.ok_or_else(|| AppError::NotFound("Juego no encontrado".into()))
}

pub fn touch_game_last_played_by_place_id(conn: &Connection, place_id: i64) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE games SET last_played_at = ?1 WHERE place_id = ?2",
        params![&now, place_id],
    )?;
    Ok(())
}

pub fn delete_game(conn: &Connection, id: &str) -> Result<bool, AppError> {
    let deleted = conn.execute("DELETE FROM games WHERE id = ?1", params![id.trim()])?;
    Ok(deleted > 0)
}

/* ============================================================================
   PRIVATE SERVERS CRUD
   ============================================================================ */

fn map_private_server_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<PrivateServerRecord> {
    Ok(PrivateServerRecord {
        id: row.get(0)?,
        game_id: row.get(1)?,
        game_name: row.get(2)?,
        place_id: row.get(3)?,
        name: row.get(4)?,
        access_code_ref: row.get(5)?,
        notes: row.get(6)?,
        created_at: row.get(7)?,
    })
}

pub fn query_private_servers(
    conn: &Connection,
    game_id: Option<&str>,
) -> Result<Vec<PrivateServerRecord>, AppError> {
    let mut list = Vec::new();
    if let Some(gid) = game_id.map(str::trim).filter(|s| !s.is_empty()) {
        let mut stmt = conn.prepare(
            "SELECT ps.id, ps.game_id, g.name, g.place_id, ps.name, ps.access_code_ref, ps.notes, ps.created_at
             FROM private_servers ps
             LEFT JOIN games g ON g.id = ps.game_id
             WHERE ps.game_id = ?1
             ORDER BY ps.name COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map(params![gid], map_private_server_row)?;
        for row in rows {
            list.push(row?);
        }
    } else {
        let mut stmt = conn.prepare(
            "SELECT ps.id, ps.game_id, g.name, g.place_id, ps.name, ps.access_code_ref, ps.notes, ps.created_at
             FROM private_servers ps
             LEFT JOIN games g ON g.id = ps.game_id
             ORDER BY g.name COLLATE NOCASE ASC, ps.name COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map([], map_private_server_row)?;
        for row in rows {
            list.push(row?);
        }
    }
    Ok(list)
}

pub fn query_private_server_by_id(
    conn: &Connection,
    id: &str,
) -> Result<Option<PrivateServerRecord>, AppError> {
    conn.query_row(
        "SELECT ps.id, ps.game_id, g.name, g.place_id, ps.name, ps.access_code_ref, ps.notes, ps.created_at
         FROM private_servers ps
         LEFT JOIN games g ON g.id = ps.game_id
         WHERE ps.id = ?1",
        params![id.trim()],
        map_private_server_row,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn insert_private_server(
    conn: &Connection,
    game_id: &str,
    name: &str,
    access_code_ref: &str,
    notes: Option<&str>,
) -> Result<PrivateServerRecord, AppError> {
    let clean_game_id = validate_non_empty(game_id, "El juego asociado", 64)?;
    if query_game_by_id(conn, &clean_game_id)?.is_none() {
        return Err(AppError::NotFound("El juego seleccionado no existe".into()));
    }
    let clean_name = validate_non_empty(name, "El nombre del servidor privado", 80)?;
    let clean_code = validate_non_empty(access_code_ref, "El enlace o código de acceso", 256)?;
    let clean_notes = clean_optional_text(notes, 300);
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO private_servers (id, game_id, name, access_code_ref, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![&id, &clean_game_id, &clean_name, &clean_code, &clean_notes, &now],
    )?;

    query_private_server_by_id(conn, &id)?
        .ok_or_else(|| AppError::Internal("No se pudo recargar el servidor privado creado".into()))
}

pub fn update_private_server(
    conn: &Connection,
    id: &str,
    name: &str,
    access_code_ref: &str,
    notes: Option<&str>,
) -> Result<PrivateServerRecord, AppError> {
    let clean_name = validate_non_empty(name, "El nombre del servidor privado", 80)?;
    let clean_code = validate_non_empty(access_code_ref, "El enlace o código de acceso", 256)?;
    let clean_notes = clean_optional_text(notes, 300);

    let changed = conn.execute(
        "UPDATE private_servers SET name = ?1, access_code_ref = ?2, notes = ?3 WHERE id = ?4",
        params![&clean_name, &clean_code, &clean_notes, id.trim()],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("Servidor privado no encontrado".into()));
    }

    query_private_server_by_id(conn, id)?
        .ok_or_else(|| AppError::NotFound("Servidor privado no encontrado".into()))
}

pub fn delete_private_server(conn: &Connection, id: &str) -> Result<bool, AppError> {
    let deleted = conn.execute("DELETE FROM private_servers WHERE id = ?1", params![id.trim()])?;
    Ok(deleted > 0)
}


// ============================================================
// Phase 3 Extensions: Presets, Notifications, Backups, OAuth & Extended Profiles
// ============================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetRecord {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub payload_json: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredNotification {
    pub id: String,
    pub category: String,
    pub level: String,
    pub title: String,
    pub message: String,
    pub is_read: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupRecord {
    pub id: String,
    pub file_path: String,
    pub size_bytes: i64,
    pub status: String,
    pub schema_version: i32,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountExtendedMeta {
    pub account_id: String,
    pub profile_url: Option<String>,
    pub tags: Vec<String>,
    pub is_favorite: bool,
    pub oauth_state: String,
    pub oauth_scopes: Option<String>,
    pub oauth_expires_at: Option<String>,
    pub oauth_subject: Option<String>,
    pub account_created_at: Option<String>,
    pub oauth_last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupExtendedMeta {
    pub group_id: String,
    pub description: Option<String>,
    pub icon: String,
}

pub fn list_account_extended_meta(conn: &Connection) -> Result<Vec<AccountExtendedMeta>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, profile_url, COALESCE(tags_json, '[]'), COALESCE(is_favorite, 0),
                COALESCE(oauth_state, 'local_only'), oauth_scopes, oauth_expires_at,
                oauth_subject, account_created_at, oauth_last_error
         FROM accounts",
    )?;
    let rows = stmt.query_map([], |row| {
        let tags_str: String = row.get(2)?;
        let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
        Ok(AccountExtendedMeta {
            account_id: row.get(0)?,
            profile_url: row.get(1)?,
            tags,
            is_favorite: row.get::<_, i64>(3)? != 0,
            oauth_state: row.get(4)?,
            oauth_scopes: row.get(5)?,
            oauth_expires_at: row.get(6)?,
            oauth_subject: row.get(7)?,
            account_created_at: row.get(8)?,
            oauth_last_error: row.get(9)?,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item?);
    }
    Ok(out)
}

pub fn update_account_extended_meta(
    conn: &Connection,
    account_id: &str,
    tags: Option<&[String]>,
    is_favorite: Option<bool>,
    profile_url: Option<&str>,
) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    if let Some(t) = tags {
        let json = serde_json::to_string(t).unwrap_or_else(|_| "[]".into());
        conn.execute(
            "UPDATE accounts SET tags_json = ?1, updated_at = ?2 WHERE id = ?3",
            params![json, &now, account_id],
        )?;
    }
    if let Some(fav) = is_favorite {
        conn.execute(
            "UPDATE accounts SET is_favorite = ?1, updated_at = ?2 WHERE id = ?3",
            params![if fav { 1 } else { 0 }, &now, account_id],
        )?;
    }
    if let Some(url) = profile_url {
        conn.execute(
            "UPDATE accounts SET profile_url = ?1, updated_at = ?2 WHERE id = ?3",
            params![url, &now, account_id],
        )?;
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn update_account_oauth_state(
    conn: &Connection,
    account_id: &str,
    oauth_state: &str,
    credential_ref: Option<&str>,
    oauth_scopes: Option<&str>,
    oauth_expires_at: Option<&str>,
    oauth_subject: Option<&str>,
    profile_url: Option<&str>,
    avatar_url: Option<&str>,
    account_created_at: Option<&str>,
    oauth_last_error: Option<&str>,
) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE accounts SET
            oauth_state = ?1,
            credential_ref = COALESCE(?2, credential_ref),
            oauth_scopes = ?3,
            oauth_expires_at = ?4,
            oauth_subject = COALESCE(?5, oauth_subject),
            profile_url = COALESCE(?6, profile_url),
            avatar_url = COALESCE(?7, avatar_url),
            account_created_at = COALESCE(?8, account_created_at),
            oauth_last_error = ?9,
            last_verified_at = ?10,
            updated_at = ?10
         WHERE id = ?11",
        params![
            oauth_state,
            credential_ref,
            oauth_scopes,
            oauth_expires_at,
            oauth_subject,
            profile_url,
            avatar_url,
            account_created_at,
            oauth_last_error,
            &now,
            account_id
        ],
    )?;
    if matches!(oauth_state, "disconnected" | "revoked") {
        conn.execute(
            "UPDATE accounts SET credential_ref = NULL WHERE id = ?1",
            params![account_id],
        )?;
    }
    Ok(())
}

pub fn list_group_extended_meta(conn: &Connection) -> Result<Vec<GroupExtendedMeta>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, description, COALESCE(icon, 'folder') FROM account_groups",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(GroupExtendedMeta {
            group_id: row.get(0)?,
            description: row.get(1)?,
            icon: row.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item?);
    }
    Ok(out)
}

pub fn update_group_extended(
    conn: &Connection,
    id: &str,
    name: &str,
    color_hex: &str,
    description: Option<&str>,
    icon: Option<&str>,
    sort_order: Option<i64>,
) -> Result<AccountGroup, AppError> {
    let grp = update_account_group(conn, id, name, color_hex)?;
    conn.execute(
        "UPDATE account_groups
         SET description = ?1,
             icon = COALESCE(?2, icon),
             sort_order = COALESCE(?3, sort_order)
         WHERE id = ?4",
        params![description, icon, sort_order, id],
    )?;
    Ok(grp)
}

pub fn delete_group_with_reassignment(
    conn: &Connection,
    id: &str,
    reassign_to_group_id: Option<&str>,
) -> Result<bool, AppError> {
    let now = Utc::now().to_rfc3339();
    if let Some(target_id) = reassign_to_group_id {
        if target_id == id {
            return Err(AppError::Validation("El grupo destino no puede ser el mismo grupo a eliminar".into()));
        }
        conn.execute(
            "UPDATE accounts SET group_id = ?1, updated_at = ?2 WHERE group_id = ?3",
            params![target_id, &now, id],
        )?;
    } else {
        conn.execute(
            "UPDATE accounts SET group_id = NULL, updated_at = ?1 WHERE group_id = ?2",
            params![&now, id],
        )?;
    }
    delete_account_group(conn, id)
}

pub fn list_presets(conn: &Connection) -> Result<Vec<PresetRecord>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, description, payload_json, created_at, updated_at
         FROM presets ORDER BY updated_at DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(PresetRecord {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            payload_json: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item?);
    }
    Ok(out)
}

pub fn create_preset(
    conn: &Connection,
    name: &str,
    description: Option<&str>,
    payload_json: &str,
) -> Result<PresetRecord, AppError> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(AppError::Validation("El nombre del preset es obligatorio".into()));
    }
    let _: serde_json::Value = serde_json::from_str(payload_json)
        .map_err(|_| AppError::Validation("El payload del preset debe ser JSON válido".into()))?;
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO presets (id, name, description, payload_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![&id, clean, description, payload_json, &now, &now],
    )?;
    Ok(PresetRecord {
        id,
        name: clean.to_string(),
        description: description.map(|s| s.to_string()),
        payload_json: payload_json.to_string(),
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_preset(
    conn: &Connection,
    id: &str,
    name: &str,
    description: Option<&str>,
    payload_json: &str,
) -> Result<PresetRecord, AppError> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(AppError::Validation("El nombre del preset es obligatorio".into()));
    }
    let _: serde_json::Value = serde_json::from_str(payload_json)
        .map_err(|_| AppError::Validation("El payload del preset debe ser JSON válido".into()))?;
    let now = Utc::now().to_rfc3339();
    let updated = conn.execute(
        "UPDATE presets SET name = ?1, description = ?2, payload_json = ?3, updated_at = ?4 WHERE id = ?5",
        params![clean, description, payload_json, &now, id],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound("Preset no encontrado".into()));
    }
    conn.query_row(
        "SELECT id, name, description, payload_json, created_at, updated_at FROM presets WHERE id = ?1",
        params![id],
        |row| {
            Ok(PresetRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                payload_json: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
    .map_err(AppError::from)
}

pub fn delete_preset(conn: &Connection, id: &str) -> Result<bool, AppError> {
    let n = conn.execute("DELETE FROM presets WHERE id = ?1", params![id])?;
    Ok(n > 0)
}

pub fn list_notifications(conn: &Connection, limit: usize) -> Result<Vec<StoredNotification>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, category, level, title, message, is_read, created_at
         FROM notifications ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![limit.min(300) as i64], |row| {
        Ok(StoredNotification {
            id: row.get(0)?,
            category: row.get(1)?,
            level: row.get(2)?,
            title: row.get(3)?,
            message: row.get(4)?,
            is_read: row.get::<_, i64>(5)? != 0,
            created_at: row.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item?);
    }
    Ok(out)
}

pub fn record_notification(
    conn: &Connection,
    category: &str,
    level: &str,
    title: &str,
    message: &str,
) -> Result<StoredNotification, AppError> {
    let safe_level = match level {
        "info" | "success" | "warning" | "error" => level,
        _ => "info",
    };
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO notifications (id, category, level, title, message, is_read, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)",
        params![&id, category, safe_level, title, message, &now],
    )?;
    Ok(StoredNotification {
        id,
        category: category.to_string(),
        level: safe_level.to_string(),
        title: title.to_string(),
        message: message.to_string(),
        is_read: false,
        created_at: now,
    })
}

pub fn mark_notification_read(conn: &Connection, id: &str, is_read: bool) -> Result<bool, AppError> {
    let n = conn.execute(
        "UPDATE notifications SET is_read = ?1 WHERE id = ?2",
        params![if is_read { 1 } else { 0 }, id],
    )?;
    Ok(n > 0)
}

pub fn mark_all_notifications_read(conn: &Connection) -> Result<usize, AppError> {
    let n = conn.execute("UPDATE notifications SET is_read = 1 WHERE is_read = 0", [])?;
    Ok(n)
}

pub fn delete_notification(conn: &Connection, id: &str) -> Result<bool, AppError> {
    let n = conn.execute("DELETE FROM notifications WHERE id = ?1", params![id])?;
    Ok(n > 0)
}

pub fn clear_notifications(conn: &Connection) -> Result<usize, AppError> {
    let n = conn.execute("DELETE FROM notifications", [])?;
    Ok(n)
}

pub fn list_backups(conn: &Connection) -> Result<Vec<BackupRecord>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, file_path, size_bytes, status, schema_version, created_at
         FROM backup_history ORDER BY created_at DESC LIMIT 50",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(BackupRecord {
            id: row.get(0)?,
            file_path: row.get(1)?,
            size_bytes: row.get(2)?,
            status: row.get(3)?,
            schema_version: row.get(4)?,
            created_at: row.get(5)?,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item?);
    }
    Ok(out)
}

pub fn record_backup(
    conn: &Connection,
    file_path: &str,
    size_bytes: i64,
    status: &str,
    schema_version: i32,
) -> Result<BackupRecord, AppError> {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO backup_history (id, file_path, size_bytes, status, schema_version, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![&id, file_path, size_bytes, status, schema_version, &now],
    )?;
    Ok(BackupRecord {
        id,
        file_path: file_path.to_string(),
        size_bytes,
        status: status.to_string(),
        schema_version,
        created_at: now,
    })
}

pub fn check_integrity(conn: &Connection) -> Result<String, AppError> {
    let status: String = conn.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
    Ok(status)
}
