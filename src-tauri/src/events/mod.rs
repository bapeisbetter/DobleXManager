use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::database::ActivityLogEntry;
use crate::modules::launcher::SupervisedInstance;
use crate::modules::process_monitor::{AppSelfTelemetry, ProcessSnapshot};

pub const EVENT_ACTIVITY_LOGGED: &str = "activity://logged";
pub const EVENT_PROCESS_SNAPSHOT: &str = "process://snapshot";
pub const EVENT_INSTANCES_UPDATED: &str = "instances://updated";
pub const EVENT_TELEMETRY_UPDATED: &str = "telemetry://updated";
pub const EVENT_CLOSE_CONFIRMATION_REQUIRED: &str = "app://close-confirmation-required";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloseConfirmationPayload {
    pub active_instances: usize,
}

pub fn emit_activity_logged(app: &AppHandle, entry: &ActivityLogEntry) {
    if let Err(err) = app.emit(EVENT_ACTIVITY_LOGGED, entry) {
        tracing::warn!("No se pudo emitir evento {}: {}", EVENT_ACTIVITY_LOGGED, err);
    }
}

pub fn emit_process_snapshot(app: &AppHandle, snapshot: &ProcessSnapshot) {
    if let Err(err) = app.emit(EVENT_PROCESS_SNAPSHOT, snapshot) {
        tracing::warn!("No se pudo emitir evento {}: {}", EVENT_PROCESS_SNAPSHOT, err);
    }
}

pub fn emit_instances_updated(app: &AppHandle, instances: &[SupervisedInstance]) {
    if let Err(err) = app.emit(EVENT_INSTANCES_UPDATED, instances) {
        tracing::warn!("No se pudo emitir evento {}: {}", EVENT_INSTANCES_UPDATED, err);
    }
}

pub fn emit_telemetry_updated(app: &AppHandle, telemetry: &AppSelfTelemetry) {
    if let Err(err) = app.emit(EVENT_TELEMETRY_UPDATED, telemetry) {
        tracing::warn!(
            "No se pudo emitir evento {}: {}",
            EVENT_TELEMETRY_UPDATED,
            err
        );
    }
}

pub fn emit_close_confirmation_required(app: &AppHandle, active_instances: usize) {
    let payload = CloseConfirmationPayload { active_instances };
    if let Err(err) = app.emit(EVENT_CLOSE_CONFIRMATION_REQUIRED, payload) {
        tracing::warn!(
            "No se pudo emitir evento {}: {}",
            EVENT_CLOSE_CONFIRMATION_REQUIRED,
            err
        );
    }
}
