use chrono::Utc;
use rusqlite::{params, Connection};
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
    pub activity_logs: u64,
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

pub fn query_entity_counts(conn: &Connection) -> Result<EntityCounts, AppError> {
    conn.query_row(
        "SELECT
            (SELECT COUNT(*) FROM accounts),
            (SELECT COUNT(*) FROM account_groups),
            (SELECT COUNT(*) FROM games),
            (SELECT COUNT(*) FROM private_servers),
            (SELECT COUNT(*) FROM activity_logs)",
        [],
        |row| {
            let accounts: i64 = row.get(0)?;
            let groups: i64 = row.get(1)?;
            let games: i64 = row.get(2)?;
            let private_servers: i64 = row.get(3)?;
            let activity_logs: i64 = row.get(4)?;

            Ok(EntityCounts {
                accounts: accounts.max(0) as u64,
                groups: groups.max(0) as u64,
                games: games.max(0) as u64,
                private_servers: private_servers.max(0) as u64,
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

    let clean_category = category.trim();
    if clean_category.is_empty() || clean_category.len() > 48 {
        return Err(AppError::Validation(
            "La categoría del registro debe tener entre 1 y 48 caracteres".into(),
        ));
    }

    let sanitized_message = sanitize_log_message(message);
    if sanitized_message.is_empty() {
        return Err(AppError::Validation(
            "El mensaje de actividad no puede estar vacío".into(),
        ));
    }

    let entry = ActivityLogEntry {
        id: Uuid::new_v4().to_string(),
        level: normalized_level.to_string(),
        category: clean_category.to_string(),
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

/// Whitelist validation for Phase 1 application preferences.
fn validate_preference(key: &str, value: &str) -> Result<(), AppError> {
    match key {
        "process_poll_interval_ms" => {
            let parsed = value.parse::<u64>().map_err(|_| {
                AppError::Validation("process_poll_interval_ms debe ser un entero positivo".into())
            })?;
            if !(2000..=60000).contains(&parsed) {
                return Err(AppError::Validation(
                    "process_poll_interval_ms debe estar entre 2000 y 60000 ms".into(),
                ));
            }
            Ok(())
        }
        "log_retention_limit" => {
            let parsed = value.parse::<u64>().map_err(|_| {
                AppError::Validation("log_retention_limit debe ser un entero positivo".into())
            })?;
            if !(50..=2000).contains(&parsed) {
                return Err(AppError::Validation(
                    "log_retention_limit debe estar entre 50 y 2000 registros".into(),
                ));
            }
            Ok(())
        }
        "confirm_on_close" | "auto_scan_processes" => {
            if value != "true" && value != "false" {
                return Err(AppError::Validation(format!(
                    "{} debe ser 'true' o 'false'",
                    key
                )));
            }
            Ok(())
        }
        _ => Err(AppError::Validation(format!(
            "Clave de preferencia no permitida en Fase 1: {}",
            key
        ))),
    }
}
