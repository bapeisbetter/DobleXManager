use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::database::migrations::CURRENT_SCHEMA_VERSION;
use crate::database::{
    AccountExtendedMeta, AccountGroup, BackupRecord, GroupExtendedMeta, PresetRecord,
    StoredNotification,
};
use crate::errors::AppError;
use crate::events::emit_activity_logged;
use crate::AppState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticCheck {
    pub id: String,
    pub name: String,
    pub status: String, // "ok" | "warn" | "error"
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReport {
    pub generated_at: String,
    pub app_version: String,
    pub os: String,
    pub arch: String,
    pub schema_version: i32,
    pub checks: Vec<DiagnosticCheck>,
    pub recent_error_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub release_url: Option<String>,
    pub changelog: Option<String>,
    pub checked_at: String,
    pub status_message: String,
}

#[tauri::command]
pub async fn list_account_extended_meta(
    state: State<'_, AppState>,
) -> Result<Vec<AccountExtendedMeta>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_account_extended_meta())
        .await
        .map_err(|e| AppError::Internal(format!("Error al leer metadatos de cuentas: {}", e)))?
}

#[tauri::command]
pub async fn update_account_extended_meta(
    state: State<'_, AppState>,
    account_id: String,
    tags: Option<Vec<String>>,
    is_favorite: Option<bool>,
    profile_url: Option<String>,
) -> Result<(), AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.update_account_extended_meta(
            &account_id,
            tags.as_deref(),
            is_favorite,
            profile_url.as_deref(),
        )
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al actualizar perfil extendido: {}", e)))?
}

#[tauri::command]
pub async fn list_group_extended_meta(
    state: State<'_, AppState>,
) -> Result<Vec<GroupExtendedMeta>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_group_extended_meta())
        .await
        .map_err(|e| AppError::Internal(format!("Error al leer metadatos de grupos: {}", e)))?
}

#[tauri::command]
pub async fn update_group_extended(
    state: State<'_, AppState>,
    id: String,
    name: String,
    color_hex: String,
    description: Option<String>,
    icon: Option<String>,
    sort_order: Option<i64>,
) -> Result<AccountGroup, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.update_group_extended(
            &id,
            &name,
            &color_hex,
            description.as_deref(),
            icon.as_deref(),
            sort_order,
        )
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al actualizar grupo: {}", e)))?
}

#[tauri::command]
pub async fn delete_group_with_reassignment(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    reassign_to_group_id: Option<String>,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (ok, log) = tauri::async_runtime::spawn_blocking(move || {
        let deleted = db.delete_group_with_reassignment(&id, reassign_to_group_id.as_deref())?;
        let entry = db.record_activity(
            "info",
            "accounts",
            "Grupo eliminado conservando sus perfiles asociados.",
        )?;
        Ok::<_, AppError>((deleted, entry))
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al eliminar grupo: {}", e)))??;
    emit_activity_logged(&app, &log);
    Ok(ok)
}

#[tauri::command]
pub async fn list_presets(state: State<'_, AppState>) -> Result<Vec<PresetRecord>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_presets())
        .await
        .map_err(|e| AppError::Internal(format!("Error al listar presets: {}", e)))?
}

#[tauri::command]
pub async fn create_preset(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
    payload_json: String,
) -> Result<PresetRecord, AppError> {
    let db = state.db.clone();
    let (rec, log) = tauri::async_runtime::spawn_blocking(move || {
        let p = db.create_preset(&name, description.as_deref(), &payload_json)?;
        let l = db.record_activity("info", "presets", &format!("Preset creado: {}.", p.name))?;
        Ok::<_, AppError>((p, l))
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al crear preset: {}", e)))??;
    emit_activity_logged(&app, &log);
    Ok(rec)
}

#[tauri::command]
pub async fn update_preset(
    state: State<'_, AppState>,
    id: String,
    name: String,
    description: Option<String>,
    payload_json: String,
) -> Result<PresetRecord, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.update_preset(&id, &name, description.as_deref(), &payload_json)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al actualizar preset: {}", e)))?
}

#[tauri::command]
pub async fn delete_preset(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (ok, log) = tauri::async_runtime::spawn_blocking(move || {
        let deleted = db.delete_preset(&id)?;
        let l = db.record_activity("info", "presets", "Preset eliminado.")?;
        Ok::<_, AppError>((deleted, l))
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al eliminar preset: {}", e)))??;
    emit_activity_logged(&app, &log);
    Ok(ok)
}

#[tauri::command]
pub async fn list_stored_notifications(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> Result<Vec<StoredNotification>, AppError> {
    let db = state.db.clone();
    let max_items = limit.unwrap_or(100);
    tauri::async_runtime::spawn_blocking(move || db.list_notifications(max_items))
        .await
        .map_err(|e| AppError::Internal(format!("Error al listar notificaciones: {}", e)))?
}

#[tauri::command]
pub async fn mark_notification_read(
    state: State<'_, AppState>,
    id: String,
    is_read: bool,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.mark_notification_read(&id, is_read))
        .await
        .map_err(|e| AppError::Internal(format!("Error al actualizar notificación: {}", e)))?
}

#[tauri::command]
pub async fn mark_all_notifications_read(state: State<'_, AppState>) -> Result<usize, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.mark_all_notifications_read())
        .await
        .map_err(|e| AppError::Internal(format!("Error al marcar notificaciones: {}", e)))?
}

#[tauri::command]
pub async fn delete_stored_notification(
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.delete_notification(&id))
        .await
        .map_err(|e| AppError::Internal(format!("Error al eliminar notificación: {}", e)))?
}

#[tauri::command]
pub async fn clear_stored_notifications(state: State<'_, AppState>) -> Result<usize, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.clear_notifications())
        .await
        .map_err(|e| AppError::Internal(format!("Error al limpiar notificaciones: {}", e)))?
}

#[tauri::command]
pub async fn list_backups(state: State<'_, AppState>) -> Result<Vec<BackupRecord>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_backups())
        .await
        .map_err(|e| AppError::Internal(format!("Error al listar respaldos: {}", e)))?
}

#[tauri::command]
pub async fn validate_database_backup(file_path: String) -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(&file_path);
        if !p.exists() {
            return Err(AppError::NotFound("Archivo de respaldo no encontrado".into()));
        }
        let conn = rusqlite::Connection::open_with_flags(
            &p,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )?;
        let res: String = conn.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
        Ok(res)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al validar respaldo: {}", e)))?
}

#[tauri::command]
pub async fn run_system_diagnostics(
    state: State<'_, AppState>,
) -> Result<DiagnosticReport, AppError> {
    let db = state.db.clone();
    let vault_status = state.vault.security_status();
    let telemetry = state.process_monitor.get_self_telemetry();
    let client_id = db.get_preference_value("oauth_client_id").ok().flatten();
    let port = db
        .get_preference_value("oauth_redirect_port")
        .ok()
        .flatten()
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(38451);
    let scopes = db
        .get_preference_value("oauth_scopes")
        .ok()
        .flatten()
        .unwrap_or_else(|| "openid profile".into());
    let oauth_status = state
        .oauth
        .config_status(client_id.as_deref(), port, &scopes, &state.vault);
    let launcher_status = state
        .instance_manager
        .environment_status(&state.process_monitor.get_cached_snapshot());

    let (integrity, recent_errors) = tauri::async_runtime::spawn_blocking(move || {
        let integ = db.check_integrity().unwrap_or_else(|e| e.to_string());
        let errs = db
            .list_activity_logs(Some("error"), 50)
            .map(|v| v.len())
            .unwrap_or(0);
        (integ, errs)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Error al ejecutar diagnóstico: {}", e)))?;

    let mut checks = Vec::new();
    checks.push(DiagnosticCheck {
        id: "sqlite_integrity".into(),
        name: "Integridad SQLite (PRAGMA integrity_check)".into(),
        status: if integrity == "ok" { "ok".into() } else { "error".into() },
        detail: format!("Resultado: {} · Esquema v{}", integrity, CURRENT_SCHEMA_VERSION),
    });
    checks.push(DiagnosticCheck {
        id: "dpapi_vault".into(),
        name: "Bóveda DPAPI (CredentialVault)".into(),
        status: if vault_status.dpapi_available { "ok".into() } else { "warn".into() },
        detail: format!(
            "{} · {} entrada(s) cifrada(s)",
            vault_status.policy_summary, vault_status.stored_entries
        ),
    });
    checks.push(DiagnosticCheck {
        id: "oauth_config".into(),
        name: "Configuración Roblox OAuth 2.0 (PKCE)".into(),
        status: if oauth_status.configured { "ok".into() } else { "warn".into() },
        detail: if oauth_status.configured {
            format!("Configurado · Redirect {}", oauth_status.redirect_uri)
        } else {
            "Pendiente de configurar Client ID oficial en Settings → Accounts.".into()
        },
    });
    checks.push(DiagnosticCheck {
        id: "roblox_protocol".into(),
        name: "Cliente y Protocolo Oficial Roblox".into(),
        status: if launcher_status.roblox_exe_path.is_some() {
            "ok".into()
        } else {
            "warn".into()
        },
        detail: launcher_status
            .roblox_exe_path
            .unwrap_or_else(|| "Se usará la asociación del protocolo roblox:// del sistema.".into()),
    });
    checks.push(DiagnosticCheck {
        id: "process_monitor".into(),
        name: "Motor de Monitorización Centralizada".into(),
        status: if telemetry.consecutive_errors == 0 {
            "ok".into()
        } else {
            "warn".into()
        },
        detail: format!(
            "Estado: {} · {} escaneos · Promedio {:.1} ms",
            telemetry.monitor_state, telemetry.total_scans, telemetry.avg_scan_duration_ms
        ),
    });

    Ok(DiagnosticReport {
        generated_at: chrono::Utc::now().to_rfc3339(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        schema_version: CURRENT_SCHEMA_VERSION,
        checks,
        recent_error_count: recent_errors,
    })
}

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, AppError> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let checked_at = chrono::Utc::now().to_rfc3339();
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("DobleXManager/0.4.0 UpdateChecker")
        .build()
        .map_err(|e| AppError::Network(format!("Error al crear cliente de actualizaciones: {}", e)))?;

    let url = "https://api.github.com/repos/bapeisbetter/DobleXManager/releases/latest";
    let resp = client.get(url).send().await;
    match resp {
        Ok(r) if r.status().is_success() => {
            let val: serde_json::Value = r.json().await.unwrap_or_default();
            let tag = val
                .get("tag_name")
                .and_then(|v| v.as_str())
                .map(|s| s.trim_start_matches('v').to_string());
            let html_url = val.get("html_url").and_then(|v| v.as_str()).map(|s| s.to_string());
            let body = val.get("body").and_then(|v| v.as_str()).map(|s| s.to_string());
            let update_available = tag
                .as_deref()
                .map(|latest| latest != current.as_str())
                .unwrap_or(false);
            Ok(UpdateCheckResult {
                current_version: current,
                latest_version: tag.clone(),
                update_available,
                release_url: html_url,
                changelog: body,
                checked_at,
                status_message: if update_available {
                    format!("Nueva versión {} disponible para descarga manual verificada.", tag.unwrap_or_default())
                } else {
                    "DobleXManager está actualizado con la última versión publicada.".into()
                },
            })
        }
        Ok(r) if r.status().as_u16() == 404 => Ok(UpdateCheckResult {
            current_version: current,
            latest_version: None,
            update_available: false,
            release_url: Some("https://github.com/bapeisbetter/DobleXManager/releases".into()),
            changelog: None,
            checked_at,
            status_message: "Aún no hay un Release publicado en GitHub Releases.".into(),
        }),
        Ok(r) => Ok(UpdateCheckResult {
            current_version: current,
            latest_version: None,
            update_available: false,
            release_url: Some("https://github.com/bapeisbetter/DobleXManager/releases".into()),
            changelog: None,
            checked_at,
            status_message: format!("No se pudo consultar GitHub Releases (HTTP {}).", r.status().as_u16()),
        }),
        Err(e) => Ok(UpdateCheckResult {
            current_version: current,
            latest_version: None,
            update_available: false,
            release_url: Some("https://github.com/bapeisbetter/DobleXManager/releases".into()),
            changelog: None,
            checked_at,
            status_message: format!("Sin conexión al servidor de actualizaciones: {}", e),
        }),
    }
}
