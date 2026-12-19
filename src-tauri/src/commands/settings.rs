use tauri::{AppHandle, State};

use crate::database::AppPreference;
use crate::errors::AppError;
use crate::events::{emit_activity_logged, emit_telemetry_updated};
use crate::modules::process_monitor::ProcessMonitor;
use crate::AppState;

fn apply_preference_to_monitor(monitor: &ProcessMonitor, key: &str, value: &str) {
    monitor.update_context(|ctx| match key {
        "process_poll_interval_ms" => {
            if let Ok(v) = value.parse::<u64>() {
                ctx.base_interval_ms = v.clamp(2_000, 60_000);
            }
        }
        "idle_poll_interval_ms" => {
            if let Ok(v) = value.parse::<u64>() {
                ctx.idle_interval_ms = v.clamp(5_000, 120_000);
            }
        }
        "pause_monitor_when_minimized" => {
            ctx.pause_when_minimized = value == "true";
        }
        "auto_scan_processes" => {
            ctx.auto_scan_enabled = value == "true";
        }
        "metrics_history_limit" => {
            if let Ok(v) = value.parse::<usize>() {
                ctx.history_limit = v.clamp(20, 300);
            }
        }
        _ => {}
    });
}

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
    let monitor = state.process_monitor.clone();

    let (updated, telemetry, entry) = tauri::async_runtime::spawn_blocking(move || {
        let pref = db.set_preference(&key, &value)?;
        apply_preference_to_monitor(&monitor, &pref.key, &pref.value);
        let telemetry = monitor.self_telemetry();
        let log_entry = db.record_activity(
            "info",
            "settings",
            &format!("Preferencia '{}' actualizada a '{}'.", pref.key, pref.value),
        )?;
        Ok::<_, AppError>((pref, telemetry, log_entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar preferencia: {}", err)))??;

    emit_telemetry_updated(&app, &telemetry);
    emit_activity_logged(&app, &entry);
    Ok(updated)
}

#[tauri::command]
pub async fn reset_app_preferences(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<AppPreference>, AppError> {
    let db = state.db.clone();
    let monitor = state.process_monitor.clone();

    let (prefs, telemetry, entry) = tauri::async_runtime::spawn_blocking(move || {
        let prefs = db.reset_default_preferences()?;
        for pref in &prefs {
            apply_preference_to_monitor(&monitor, &pref.key, &pref.value);
        }
        let telemetry = monitor.self_telemetry();
        let entry = db.record_activity(
            "info",
            "settings",
            "Preferencias restauradas a los valores predeterminados.",
        )?;
        Ok::<_, AppError>((prefs, telemetry, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al restaurar preferencias: {}", err)))??;

    emit_telemetry_updated(&app, &telemetry);
    emit_activity_logged(&app, &entry);
    Ok(prefs)
}
