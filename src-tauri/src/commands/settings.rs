use tauri::{AppHandle, State};

use crate::database::AppPreference;
use crate::errors::AppError;
use crate::events::emit_activity_logged;
use crate::AppState;

#[tauri::command]
pub async fn get_app_preferences(
    state: State<'_, AppState>,
) -> Result<Vec<AppPreference>, AppError> {
    let db = state.db.clone();

    tauri::async_runtime::spawn_blocking(move || db.get_preferences())
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al cargar preferencias: {}", err)))?
}

#[tauri::command]
pub async fn update_app_preference(
    app: AppHandle,
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<AppPreference, AppError> {
    let db = state.db.clone();

    let (updated, entry) = tauri::async_runtime::spawn_blocking(move || {
        let pref = db.set_preference(&key, &value)?;
        let log_entry = db.record_activity(
            "info",
            "settings",
            &format!("Preferencia '{}' actualizada a '{}'.", pref.key, pref.value),
        )?;
        Ok::<(AppPreference, crate::database::ActivityLogEntry), AppError>((pref, log_entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar preferencia: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(updated)
}
