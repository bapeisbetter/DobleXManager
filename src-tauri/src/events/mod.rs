use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Runtime};

use crate::database::ActivityLogEntry;
use crate::modules::launcher::SupervisedInstance;
use crate::modules::process_monitor::ProcessSnapshot;

pub const EVENT_PROCESS_SNAPSHOT: &str = "process://snapshot-updated";
pub const EVENT_ACTIVITY_LOGGED: &str = "activity://logged";
pub const EVENT_INSTANCES_UPDATED: &str = "instances://updated";
pub const EVENT_CLOSE_CONFIRMATION_REQUIRED: &str = "app://close-confirmation-required";
pub const EVENT_ACCOUNT_LOGIN_RESULT: &str = "account://login-result";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessSnapshotEvent {
    pub snapshot: ProcessSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityLoggedEvent {
    pub entry: ActivityLogEntry,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstancesUpdatedEvent {
    pub instances: Vec<SupervisedInstance>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloseConfirmationEvent {
    pub active_instances: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountLoginResultEvent {
    pub success: bool,
    pub account_id: Option<String>,
    pub username: Option<String>,
    pub message: String,
}

pub fn emit_activity_logged<R: Runtime>(app: &AppHandle<R>, entry: &ActivityLogEntry) {
    let payload = ActivityLoggedEvent {
        entry: entry.clone(),
    };
    if let Err(err) = app.emit(EVENT_ACTIVITY_LOGGED, payload) {
        tracing::warn!("No se pudo emitir evento {}: {}", EVENT_ACTIVITY_LOGGED, err);
    }
}

pub fn emit_process_snapshot<R: Runtime>(app: &AppHandle<R>, snapshot: &ProcessSnapshot) {
    let payload = ProcessSnapshotEvent {
        snapshot: snapshot.clone(),
    };
    if let Err(err) = app.emit(EVENT_PROCESS_SNAPSHOT, payload) {
        tracing::warn!(
            "No se pudo emitir evento {}: {}",
            EVENT_PROCESS_SNAPSHOT,
            err
        );
    }
}

pub fn emit_instances_updated<R: Runtime>(app: &AppHandle<R>, instances: &[SupervisedInstance]) {
    let payload = InstancesUpdatedEvent {
        instances: instances.to_vec(),
    };
    if let Err(err) = app.emit(EVENT_INSTANCES_UPDATED, payload) {
        tracing::warn!(
            "No se pudo emitir evento {}: {}",
            EVENT_INSTANCES_UPDATED,
            err
        );
    }
}

pub fn emit_close_confirmation_required<R: Runtime>(app: &AppHandle<R>, active_instances: usize) {
    let payload = CloseConfirmationEvent { active_instances };
    if let Err(err) = app.emit(EVENT_CLOSE_CONFIRMATION_REQUIRED, payload) {
        tracing::warn!(
            "No se pudo emitir evento {}: {}",
            EVENT_CLOSE_CONFIRMATION_REQUIRED,
            err
        );
    }
}

pub fn emit_account_login_result<R: Runtime>(app: &AppHandle<R>, event: AccountLoginResultEvent) {
    if let Err(err) = app.emit(EVENT_ACCOUNT_LOGIN_RESULT, event) {
        tracing::warn!(
            "No se pudo emitir evento {}: {}",
            EVENT_ACCOUNT_LOGIN_RESULT,
            err
        );
    }
}
