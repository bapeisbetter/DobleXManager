use serde::Serialize;
use tauri::State;

use crate::database::{ActivityLogEntry, EntityCounts};
use crate::errors::AppError;
use crate::modules::process_monitor::ProcessSnapshot;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardSummary {
    pub counts: EntityCounts,
    pub process_snapshot: ProcessSnapshot,
    pub recent_activity: Vec<ActivityLogEntry>,
    pub backend_status: String,
    pub database_ready: bool,
}

#[tauri::command]
pub async fn get_dashboard_summary(
    state: State<'_, AppState>,
) -> Result<DashboardSummary, AppError> {
    let db = state.db.clone();
    let monitor = state.process_monitor.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let counts = db.get_entity_counts()?;
        let recent_activity = db.list_activity_logs(None, 8)?;
        let auto_scan_enabled = db
            .get_preference_value("auto_scan_processes")?
            .map(|v| v == "true")
            .unwrap_or(true);

        let process_snapshot = if auto_scan_enabled {
            monitor.scan_roblox_processes()?
        } else {
            ProcessSnapshot {
                scanned_at: String::new(),
                total_instances: 0,
                total_memory_mb: 0.0,
                processes: Vec::new(),
            }
        };

        Ok(DashboardSummary {
            counts,
            process_snapshot,
            recent_activity,
            backend_status: "operational".to_string(),
            database_ready: true,
        })
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al construir resumen del Dashboard: {}", err)))?
}
