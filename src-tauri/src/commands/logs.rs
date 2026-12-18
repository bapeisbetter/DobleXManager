use tauri::{AppHandle, State};

use crate::database::ActivityLogEntry;
use crate::errors::AppError;
use crate::events::emit_activity_logged;
use crate::AppState;

#[tauri::command]
pub async fn get_activity_logs(
    state: State<'_, AppState>,
    level: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<ActivityLogEntry>, AppError> {
    let db = state.db.clone();
    let max_rows = limit.unwrap_or(100);

    tauri::async_runtime::spawn_blocking(move || {
        db.list_activity_logs(level.as_deref(), max_rows)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al leer registros: {}", err)))?
}

#[tauri::command]
pub async fn clear_activity_logs(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, AppError> {
    let db = state.db.clone();

    let (deleted, entry) = tauri::async_runtime::spawn_blocking(move || {
        let removed = db.clear_activity_logs()?;
        let log_entry = db.record_activity(
            "info",
            "logs",
            &format!("Historial limpiado ({} registro(s) eliminado(s)).", removed),
        )?;
        Ok::<(usize, ActivityLogEntry), AppError>((removed, log_entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al limpiar registros: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(deleted)
}
