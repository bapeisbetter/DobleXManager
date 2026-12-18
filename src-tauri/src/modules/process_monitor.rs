use std::sync::Mutex;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System};

use crate::errors::AppError;

/// Known Roblox desktop client executable names (case-insensitive).
const ROBLOX_PROCESS_NAMES: &[&str] = &["robloxplayerbeta.exe", "robloxplayerbeta"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxProcessInfo {
    pub pid: u32,
    pub name: String,
    pub memory_mb: f64,
    pub cpu_percent: f32,
    pub run_time_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessSnapshot {
    pub scanned_at: String,
    pub total_instances: usize,
    pub total_memory_mb: f64,
    pub processes: Vec<RobloxProcessInfo>,
}

/// Phase 1 read-only process monitor.
/// Detects active Roblox client processes without modifying or injecting into them.
/// Designed to serve as the foundation for Phase 2 multi-instance orchestration.
pub struct ProcessMonitor {
    system: Mutex<System>,
}

impl ProcessMonitor {
    pub fn new() -> Self {
        let specifics = RefreshKind::nothing().with_processes(
            ProcessRefreshKind::nothing()
                .with_memory()
                .with_cpu(),
        );
        Self {
            system: Mutex::new(System::new_with_specifics(specifics)),
        }
    }

    /// Scans the host OS process table and returns a snapshot of running Roblox client processes.
    pub fn scan_roblox_processes(&self) -> Result<ProcessSnapshot, AppError> {
        let mut system = self
            .system
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo adquirir bloqueo del monitor de procesos".into()))?;

        system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing()
                .with_memory()
                .with_cpu(),
        );

        let mut processes: Vec<RobloxProcessInfo> = system
            .processes()
            .values()
            .filter_map(|proc_| {
                let proc_name = proc_.name().to_string_lossy().to_string();
                if is_roblox_client_process(&proc_name) {
                    let memory_mb = (proc_.memory() as f64) / (1024.0 * 1024.0);
                    Some(RobloxProcessInfo {
                        pid: proc_.pid().as_u32(),
                        name: proc_name,
                        memory_mb: (memory_mb * 100.0).round() / 100.0,
                        cpu_percent: (proc_.cpu_usage() * 10.0).round() / 10.0,
                        run_time_secs: proc_.run_time(),
                    })
                } else {
                    None
                }
            })
            .collect();

        processes.sort_by_key(|p| p.pid);

        let total_memory_mb =
            (processes.iter().map(|p| p.memory_mb).sum::<f64>() * 100.0).round() / 100.0;

        Ok(ProcessSnapshot {
            scanned_at: Utc::now().to_rfc3339(),
            total_instances: processes.len(),
            total_memory_mb,
            processes,
        })
    }
}

impl Default for ProcessMonitor {
    fn default() -> Self {
        Self::new()
    }
}

pub fn is_roblox_client_process(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    ROBLOX_PROCESS_NAMES.iter().any(|target| lower == *target)
}

#[cfg(test)]
mod tests {
    use super::is_roblox_client_process;

    #[test]
    fn matches_windows_roblox_client_process() {
        assert!(is_roblox_client_process("RobloxPlayerBeta.exe"));
        assert!(is_roblox_client_process("robloxplayerbeta.exe"));
        assert!(!is_roblox_client_process("RobloxStudioBeta.exe"));
        assert!(!is_roblox_client_process("chrome.exe"));
    }
}
