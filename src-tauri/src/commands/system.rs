use chrono::Utc;
use serde::Serialize;
use tauri::{AppHandle, State};

use crate::database::migrations::CURRENT_SCHEMA_VERSION;
use crate::errors::AppError;
use crate::events::{
    emit_activity_logged, emit_instances_updated, emit_process_snapshot, emit_telemetry_updated,
};
use crate::modules::credentials::VaultSecurityStatus;
use crate::modules::process_monitor::{AppSelfTelemetry, MetricsHistoryPoint, ProcessSnapshot};
use crate::modules::roblox_api::ApiCacheStats;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub app_name: String,
    pub version: String,
    pub os: String,
    pub arch: String,
    pub database_path: String,
    pub database_ready: bool,
    pub schema_version: i32,
    pub started_at: String,
    pub vault_status: VaultSecurityStatus,
    pub api_cache: ApiCacheStats,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryPayload {
    pub telemetry: AppSelfTelemetry,
    pub history: Vec<MetricsHistoryPoint>,
}

#[tauri::command]
pub async fn get_system_info(state: State<'_, AppState>) -> Result<SystemInfo, AppError> {
    let db = state.db.clone();
    let vault = state.vault.clone();
    let api = state.roblox_api.clone();
    let started_at = state.started_at.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let database_ready = db.health_check().unwrap_or(false);
        Ok(SystemInfo {
            app_name: "Doble X Manager".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            os: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            database_path: db.path_display(),
            database_ready,
            schema_version: CURRENT_SCHEMA_VERSION,
            started_at,
            vault_status: vault.security_status(),
            api_cache: api.cache_stats(),
        })
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al consultar información del sistema: {}", err)))?
}

/// Centralized process scan command. Performs ONE `sysinfo` refresh, updates the shared
/// snapshot + metrics history + self-telemetry, projects supervised instances from that
/// exact same snapshot, and emits updates to all frontend listeners.
#[tauri::command]
pub async fn scan_roblox_processes(
    app: AppHandle,
    state: State<'_, AppState>,
    silent: Option<bool>,
) -> Result<ProcessSnapshot, AppError> {
    let monitor = state.process_monitor.clone();
    let manager = state.instance_manager.clone();
    let db = state.db.clone();
    let is_silent = silent.unwrap_or(false);

    let (snapshot, instances, telemetry, log_entry) =
        tauri::async_runtime::spawn_blocking(move || {
            let snapshot = monitor.scan_roblox_processes()?;
            let instances = manager.list_instances_from_snapshot(&snapshot)?;
            let telemetry = monitor.self_telemetry();

            let entry = if is_silent {
                None
            } else {
                let message = format!(
                    "Escaneo de procesos completado ({} ms): {} instancia(s) Roblox, {:.1} MB RAM.",
                    snapshot.scan_duration_ms, snapshot.total_instances, snapshot.total_memory_mb
                );
                db.record_activity("info", "processes", &message).ok()
            };

            Ok::<_, AppError>((snapshot, instances, telemetry, entry))
        })
        .await
        .map_err(|err| AppError::Internal(format!("Fallo en tarea de escaneo: {}", err)))??;

    emit_process_snapshot(&app, &snapshot);
    emit_instances_updated(&app, &instances);
    emit_telemetry_updated(&app, &telemetry);
    if let Some(entry) = log_entry {
        emit_activity_logged(&app, &entry);
    }

    Ok(snapshot)
}

#[tauri::command]
pub async fn get_app_telemetry(state: State<'_, AppState>) -> Result<TelemetryPayload, AppError> {
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || TelemetryPayload {
        telemetry: monitor.self_telemetry(),
        history: monitor.history(),
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al leer telemetría: {}", err)))
}

#[tauri::command]
pub async fn update_monitor_context(
    app: AppHandle,
    state: State<'_, AppState>,
    monitor_visible: Option<bool>,
    app_minimized: Option<bool>,
) -> Result<AppSelfTelemetry, AppError> {
    let monitor = state.process_monitor.clone();
    let telemetry = tauri::async_runtime::spawn_blocking(move || {
        monitor.update_context(|ctx| {
            if let Some(vis) = monitor_visible {
                ctx.monitor_visible = vis;
            }
            if let Some(min) = app_minimized {
                ctx.app_minimized = min;
            }
        });
        monitor.self_telemetry()
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar contexto del monitor: {}", err)))?;

    emit_telemetry_updated(&app, &telemetry);
    Ok(telemetry)
}

#[tauri::command]
pub async fn clear_metrics_history(state: State<'_, AppState>) -> Result<(), AppError> {
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || {
        monitor.clear_history();
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al limpiar historial de métricas: {}", err)))
}

#[tauri::command]
pub async fn clear_api_cache(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, AppError> {
    let api = state.roblox_api.clone();
    let db = state.db.clone();
    let (removed, entry) = tauri::async_runtime::spawn_blocking(move || {
        let removed = api.clear_cache();
        let entry = db
            .record_activity(
                "info",
                "system",
                &format!("Caché de Roblox API limpiada ({} entrada(s)).", removed),
            )
            .ok();
        (removed, entry)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al limpiar caché de API: {}", err)))?;

    if let Some(entry) = entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(removed)
}

#[tauri::command]
pub async fn create_database_backup(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, AppError> {
    let db = state.db.clone();
    let backup_dir = state.data_dir.join("backups");

    let (backup_path, entry) = tauri::async_runtime::spawn_blocking(move || {
        let stamp = Utc::now().format("%Y%m%d_%H%M%S");
        let target = backup_dir.join(format!("doble_x_manager_backup_{}.db", stamp));
        let saved = db.create_backup(&target)?;
        let size_bytes = std::fs::metadata(&saved).map(|m| m.len() as i64).unwrap_or(0);
        let _ = db.record_backup(&saved, size_bytes, "ok", CURRENT_SCHEMA_VERSION);
        let entry = db.record_activity(
            "info",
            "database",
            &format!("Respaldo consistente de SQLite generado: {}", saved),
        )?;
        Ok::<_, AppError>((saved, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al generar respaldo SQLite: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(backup_path)
}
