use serde::Serialize;
use tauri::{AppHandle, State};

use crate::database::migrations::CURRENT_SCHEMA_VERSION;
use crate::errors::AppError;
use crate::events::{emit_activity_logged, emit_process_snapshot};
use crate::modules::process_monitor::ProcessSnapshot;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub app_name: String,
    pub app_version: String,
    pub phase: String,
    pub os: String,
    pub arch: String,
    pub started_at: String,
    pub database_ready: bool,
    pub database_schema_version: i32,
    pub database_path: String,
}

#[tauri::command]
pub async fn get_system_info(state: State<'_, AppState>) -> Result<SystemInfo, AppError> {
    let db = state.db.clone();
    let started_at = state.started_at.clone();

    let (database_ready, database_path) = tauri::async_runtime::spawn_blocking(move || {
        let ready = db.health_check().unwrap_or(false);
        (ready, db.path_display())
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo en tarea de sistema: {}", err)))?;

    Ok(SystemInfo {
        app_name: "Doble X Manager".to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        phase: "Fase 2/3 — Motor Multi-Instancia".to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        started_at,
        database_ready,
        database_schema_version: CURRENT_SCHEMA_VERSION,
        database_path,
    })
}

#[tauri::command]
pub async fn scan_roblox_processes(
    app: AppHandle,
    state: State<'_, AppState>,
    silent: Option<bool>,
) -> Result<ProcessSnapshot, AppError> {
    let monitor = state.process_monitor.clone();
    let db = state.db.clone();
    let is_silent = silent.unwrap_or(false);

    let snapshot = tauri::async_runtime::spawn_blocking(move || monitor.scan_roblox_processes())
        .await
        .map_err(|err| AppError::ProcessMonitor(format!("Fallo en escaneo asíncrono: {}", err)))??;

    emit_process_snapshot(&app, &snapshot);

    if !is_silent {
        let count = snapshot.total_instances;
        if let Ok(entry) = tauri::async_runtime::spawn_blocking(move || {
            db.record_activity(
                "info",
                "processes",
                &format!(
                    "Escaneo de procesos ejecutado: {} instancia(s) de Roblox detectada(s).",
                    count
                ),
            )
        })
        .await
        .map_err(|err| AppError::Internal(err.to_string()))
        .and_then(|res| res)
        {
            emit_activity_logged(&app, &entry);
        }
    }

    Ok(snapshot)
}
