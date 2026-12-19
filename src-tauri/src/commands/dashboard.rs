use serde::Serialize;
use tauri::State;

use crate::database::{ActivityLogEntry, EntityCounts};
use crate::errors::AppError;
use crate::modules::process_monitor::{AppSelfTelemetry, MetricsHistoryPoint, ProcessSnapshot};
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardSummary {
    pub counts: EntityCounts,
    pub process_snapshot: ProcessSnapshot,
    pub recent_activity: Vec<ActivityLogEntry>,
    pub self_telemetry: AppSelfTelemetry,
    pub metrics_history: Vec<MetricsHistoryPoint>,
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
        let recent_activity = db.list_activity_logs(None, 12)?;
        let auto_scan_enabled = db
            .get_preference_value("auto_scan_processes")?
            .map(|v| v == "true")
            .unwrap_or(true);

        // Reuse the centralized cached snapshot; only perform an initial scan if empty.
        let cached = monitor.latest_snapshot();
        let process_snapshot = if !cached.scanned_at.is_empty() {
            cached
        } else if auto_scan_enabled {
            monitor.scan_roblox_processes()?
        } else {
            ProcessSnapshot::empty()
        };

        let self_telemetry = monitor.self_telemetry();
        let metrics_history = monitor.history();

        Ok(DashboardSummary {
            counts,
            process_snapshot,
            recent_activity,
            self_telemetry,
            metrics_history,
            backend_status: "operational".to_string(),
            database_ready: true,
        })
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al construir resumen del Dashboard: {}", err)))?
}
