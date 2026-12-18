use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Runtime};

use crate::database::ActivityLogEntry;
use crate::modules::process_monitor::ProcessSnapshot;

pub const EVENT_PROCESS_SNAPSHOT: &str = "process://snapshot-updated";
pub const EVENT_ACTIVITY_LOGGED: &str = "activity://logged";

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
