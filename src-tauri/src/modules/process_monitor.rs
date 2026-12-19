use std::collections::VecDeque;
use std::sync::{Mutex, RwLock};
use std::time::Instant;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System, UpdateKind};

use crate::errors::AppError;
use crate::modules::win32::{self, ScreenRect};

/// Known Roblox desktop client executable names (case-insensitive).
const ROBLOX_PROCESS_NAMES: &[&str] = &["robloxplayerbeta.exe", "robloxplayerbeta"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProcessIdentity {
    pub pid: u32,
    pub start_time_secs: u64,
    pub exe_path: Option<String>,
    pub instance_id: String,
}

impl ProcessIdentity {
    pub fn build_instance_id(pid: u32, start_time_secs: u64) -> String {
        format!("{}-{}", pid, start_time_secs)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxProcessInfo {
    pub pid: u32,
    pub start_time_secs: u64,
    pub started_at: Option<String>,
    pub instance_id: String,
    pub name: String,
    pub exe_path: Option<String>,
    /// `"running"` | `"not_responding"` | `"unknown"`
    pub status: String,
    pub memory_mb: f64,
    /// Normalized CPU usage (0.0..=100.0) across logical CPU cores.
    pub cpu_percent: f32,
    pub run_time_secs: u64,
    pub has_window: bool,
    pub window_title: Option<String>,
    pub window_rect: Option<ScreenRect>,
    pub monitor_index: Option<usize>,
    pub is_minimized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessSnapshot {
    pub scanned_at: String,
    pub total_instances: usize,
    pub total_memory_mb: f64,
    pub total_cpu_percent: f32,
    pub scan_duration_ms: u64,
    pub cpu_normalization_cores: usize,
    pub processes: Vec<RobloxProcessInfo>,
}

impl ProcessSnapshot {
    pub fn empty() -> Self {
        Self {
            scanned_at: String::new(),
            total_instances: 0,
            total_memory_mb: 0.0,
            total_cpu_percent: 0.0,
            scan_duration_ms: 0,
            cpu_normalization_cores: std::thread::available_parallelism()
                .map(|n| n.get())
                .unwrap_or(1),
            processes: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetricsHistoryPoint {
    pub timestamp: String,
    pub total_cpu_percent: f32,
    pub total_memory_mb: f64,
    pub process_count: usize,
    pub app_cpu_percent: f32,
    pub app_memory_mb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorContext {
    pub monitor_visible: bool,
    pub app_minimized: bool,
    pub shutting_down: bool,
    pub auto_scan_enabled: bool,
    pub base_interval_ms: u64,
    pub idle_interval_ms: u64,
    pub pause_when_minimized: bool,
    pub history_limit: usize,
}

impl Default for MonitorContext {
    fn default() -> Self {
        Self {
            monitor_visible: true,
            app_minimized: false,
            shutting_down: false,
            auto_scan_enabled: true,
            base_interval_ms: 5_000,
            idle_interval_ms: 15_000,
            pause_when_minimized: true,
            history_limit: 60,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSelfTelemetry {
    pub app_pid: u32,
    pub app_cpu_percent: f32,
    pub app_memory_mb: f64,
    pub monitor_state: String,
    pub active_interval_ms: Option<u64>,
    pub total_scans: u64,
    pub last_scan_duration_ms: u64,
    pub avg_scan_duration_ms: f64,
    pub consecutive_errors: u32,
    pub total_errors: u64,
    pub history_size: usize,
    pub cpu_normalization_cores: usize,
    pub cpu_measurement_method: String,
    pub last_scanned_at: Option<String>,
}

struct TelemetryCounters {
    total_scans: u64,
    last_scan_duration_ms: u64,
    cumulative_scan_duration_ms: u64,
    consecutive_errors: u32,
    total_errors: u64,
    app_cpu_percent: f32,
    app_memory_mb: f64,
    last_scanned_at: Option<String>,
}

impl Default for TelemetryCounters {
    fn default() -> Self {
        Self {
            total_scans: 0,
            last_scan_duration_ms: 0,
            cumulative_scan_duration_ms: 0,
            consecutive_errors: 0,
            total_errors: 0,
            app_cpu_percent: 0.0,
            app_memory_mb: 0.0,
            last_scanned_at: None,
        }
    }
}

/// Computes the adaptive polling interval in milliseconds based on current app state,
/// active process count, and error backoff. Returns `None` when polling should pause/stop.
pub fn compute_adaptive_interval_ms(
    ctx: &MonitorContext,
    process_count: usize,
    consecutive_errors: u32,
) -> Option<u64> {
    if ctx.shutting_down || !ctx.auto_scan_enabled {
        return None;
    }
    if ctx.app_minimized && ctx.pause_when_minimized {
        return None;
    }

    let base = ctx.base_interval_ms.clamp(2_000, 60_000);
    let idle = ctx.idle_interval_ms.clamp(base, 120_000);

    if consecutive_errors > 0 {
        let shift = consecutive_errors.min(4);
        let backed_off = base.saturating_mul(1u64 << shift);
        return Some(backed_off.min(60_000));
    }

    if process_count == 0 {
        return Some(idle);
    }

    if ctx.monitor_visible {
        Some(base)
    } else {
        Some(base.saturating_mul(2).min(30_000))
    }
}

pub fn describe_monitor_state(
    ctx: &MonitorContext,
    process_count: usize,
    consecutive_errors: u32,
) -> String {
    if ctx.shutting_down {
        return "shutting_down".to_string();
    }
    if !ctx.auto_scan_enabled {
        return "manual_only".to_string();
    }
    if ctx.app_minimized && ctx.pause_when_minimized {
        return "paused_minimized".to_string();
    }
    if consecutive_errors > 0 {
        return "error_backoff".to_string();
    }
    if process_count == 0 {
        return "idle_low_power".to_string();
    }
    if ctx.monitor_visible {
        "active_focused".to_string()
    } else {
        "active_background".to_string()
    }
}

/// Centralized, single-source-of-truth process monitor for DobleXManager.
///
/// Design goals:
/// - Eliminates duplicate scans: only `scan_roblox_processes()` refreshes `sysinfo`;
///   Dashboard, Process Manager, Workspace Manager, and `CloseRequested` read from the
///   shared cached `ProcessSnapshot`.
/// - Normalizes CPU usage by logical CPU core count so values match Windows Task Manager.
/// - Records DobleXManager's own CPU and RAM telemetry in the exact same scan pass.
/// - Tracks a bounded ring buffer of historical metrics for lightweight frontend charts.
pub struct ProcessMonitor {
    system: Mutex<System>,
    latest: RwLock<ProcessSnapshot>,
    history: RwLock<VecDeque<MetricsHistoryPoint>>,
    context: RwLock<MonitorContext>,
    telemetry: RwLock<TelemetryCounters>,
    cpu_cores: usize,
    app_pid: u32,
}

impl ProcessMonitor {
    pub fn new() -> Self {
        let specifics = RefreshKind::nothing().with_processes(
            ProcessRefreshKind::nothing()
                .with_memory()
                .with_cpu()
                .with_exe(UpdateKind::OnlyIfNotSet),
        );
        let cpu_cores = std::thread::available_parallelism()
            .map(|n| n.get().max(1))
            .unwrap_or(1);
        Self {
            system: Mutex::new(System::new_with_specifics(specifics)),
            latest: RwLock::new(ProcessSnapshot::empty()),
            history: RwLock::new(VecDeque::with_capacity(64)),
            context: RwLock::new(MonitorContext::default()),
            telemetry: RwLock::new(TelemetryCounters::default()),
            cpu_cores,
            app_pid: std::process::id(),
        }
    }

    pub fn update_context(&self, updater: impl FnOnce(&mut MonitorContext)) -> MonitorContext {
        if let Ok(mut ctx) = self.context.write() {
            updater(&mut ctx);
            ctx.clone()
        } else {
            MonitorContext::default()
        }
    }

    pub fn get_context(&self) -> MonitorContext {
        self.context
            .read()
            .map(|c| c.clone())
            .unwrap_or_default()
    }

    pub fn mark_shutting_down(&self) {
        let _ = self.update_context(|ctx| {
            ctx.shutting_down = true;
        });
    }

    /// Returns the most recent cached snapshot WITHOUT triggering a new OS scan.
    pub fn latest_snapshot(&self) -> ProcessSnapshot {
        self.latest
            .read()
            .map(|s| s.clone())
            .unwrap_or_else(|_| ProcessSnapshot::empty())
    }

    pub fn history(&self) -> Vec<MetricsHistoryPoint> {
        self.history
            .read()
            .map(|h| h.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn clear_history(&self) {
        if let Ok(mut h) = self.history.write() {
            h.clear();
        }
    }

    pub fn record_scan_error(&self) {
        if let Ok(mut t) = self.telemetry.write() {
            t.consecutive_errors = t.consecutive_errors.saturating_add(1);
            t.total_errors = t.total_errors.saturating_add(1);
        }
    }

    pub fn self_telemetry(&self) -> AppSelfTelemetry {
        let ctx = self.get_context();
        let snap = self.latest_snapshot();
        let hist_len = self.history.read().map(|h| h.len()).unwrap_or(0);
        let t = self.telemetry.read();

        let (
            total_scans,
            last_dur,
            avg_dur,
            consec_err,
            total_err,
            app_cpu,
            app_mem,
            last_at,
        ) = match t {
            Ok(guard) => {
                let avg = if guard.total_scans > 0 {
                    (guard.cumulative_scan_duration_ms as f64) / (guard.total_scans as f64)
                } else {
                    0.0
                };
                (
                    guard.total_scans,
                    guard.last_scan_duration_ms,
                    (avg * 10.0).round() / 10.0,
                    guard.consecutive_errors,
                    guard.total_errors,
                    guard.app_cpu_percent,
                    guard.app_memory_mb,
                    guard.last_scanned_at.clone(),
                )
            }
            Err(_) => (0, 0, 0.0, 0, 0, 0.0, 0.0, None),
        };

        let active_interval_ms =
            compute_adaptive_interval_ms(&ctx, snap.total_instances, consec_err);
        let monitor_state = describe_monitor_state(&ctx, snap.total_instances, consec_err);

        AppSelfTelemetry {
            app_pid: self.app_pid,
            app_cpu_percent: app_cpu,
            app_memory_mb: app_mem,
            monitor_state,
            active_interval_ms,
            total_scans,
            last_scan_duration_ms: last_dur,
            avg_scan_duration_ms: avg_dur,
            consecutive_errors: consec_err,
            total_errors: total_err,
            history_size: hist_len,
            cpu_normalization_cores: self.cpu_cores,
            cpu_measurement_method: format!(
                "sysinfo delta CPU normalizado entre {} núcleos lógicos (escala 0–100%)",
                self.cpu_cores
            ),
            last_scanned_at: last_at,
        }
    }

    /// Performs ONE centralized OS process table scan, capturing all Roblox client processes
    /// and DobleXManager's own self-telemetry in a single pass.
    pub fn scan_roblox_processes(&self) -> Result<ProcessSnapshot, AppError> {
        let started = Instant::now();
        let mut system = self.system.lock().map_err(|_| {
            self.record_scan_error();
            AppError::StateLock("No se pudo adquirir bloqueo del monitor de procesos".into())
        })?;

        system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing()
                .with_memory()
                .with_cpu()
                .with_exe(UpdateKind::OnlyIfNotSet),
        );

        let cores_f32 = self.cpu_cores.max(1) as f32;
        let self_pid = Pid::from_u32(self.app_pid);
        let (app_cpu, app_mem) = system
            .process(self_pid)
            .map(|p| {
                let cpu = ((p.cpu_usage() / cores_f32).clamp(0.0, 100.0) * 10.0).round() / 10.0;
                let mem = ((p.memory() as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0;
                (cpu, mem)
            })
            .unwrap_or((0.0, 0.0));

        let mut processes: Vec<RobloxProcessInfo> = system
            .processes()
            .values()
            .filter_map(|proc_| {
                let proc_name = proc_.name().to_string_lossy().to_string();
                if !is_roblox_client_process(&proc_name) {
                    return None;
                }
                let pid = proc_.pid().as_u32();
                let start_time_secs = proc_.start_time();
                let started_at = DateTime::<Utc>::from_timestamp(start_time_secs as i64, 0)
                    .map(|dt| dt.to_rfc3339());
                let exe_path = proc_.exe().map(|p| p.to_string_lossy().to_string());
                let memory_mb =
                    ((proc_.memory() as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0;
                let cpu_percent =
                    ((proc_.cpu_usage() / cores_f32).clamp(0.0, 100.0) * 10.0).round() / 10.0;

                Some(RobloxProcessInfo {
                    pid,
                    start_time_secs,
                    started_at,
                    instance_id: ProcessIdentity::build_instance_id(pid, start_time_secs),
                    name: proc_name,
                    exe_path,
                    status: "running".to_string(),
                    memory_mb,
                    cpu_percent,
                    run_time_secs: proc_.run_time(),
                    has_window: false,
                    window_title: None,
                    window_rect: None,
                    monitor_index: None,
                    is_minimized: false,
                })
            })
            .collect();

        // Release sysinfo Mutex BEFORE Win32 window queries so lock hold time is minimal.
        drop(system);

        for proc_info in &mut processes {
            if let Some(win) = win32::get_window_info_for_pid(proc_info.pid) {
                proc_info.has_window = true;
                proc_info.window_title = if win.title.is_empty() {
                    None
                } else {
                    Some(win.title)
                };
                proc_info.window_rect = Some(win.rect);
                proc_info.monitor_index = win.monitor_index;
                proc_info.is_minimized = win.is_minimized;
                if win.is_hung {
                    proc_info.status = "not_responding".to_string();
                }
            }
        }

        processes.sort_by_key(|p| (p.start_time_secs, p.pid));

        let total_memory_mb =
            (processes.iter().map(|p| p.memory_mb).sum::<f64>() * 100.0).round() / 100.0;
        let total_cpu_percent =
            (processes.iter().map(|p| p.cpu_percent).sum::<f32>().min(100.0) * 10.0).round() / 10.0;
        let scanned_at = Utc::now().to_rfc3339();
        let duration_ms = started.elapsed().as_millis() as u64;

        let snapshot = ProcessSnapshot {
            scanned_at: scanned_at.clone(),
            total_instances: processes.len(),
            total_memory_mb,
            total_cpu_percent,
            scan_duration_ms: duration_ms,
            cpu_normalization_cores: self.cpu_cores,
            processes,
        };

        if let Ok(mut latest_guard) = self.latest.write() {
            *latest_guard = snapshot.clone();
        }

        let history_limit = self.get_context().history_limit.clamp(20, 300);
        if let Ok(mut hist) = self.history.write() {
            hist.push_back(MetricsHistoryPoint {
                timestamp: scanned_at.clone(),
                total_cpu_percent,
                total_memory_mb,
                process_count: snapshot.total_instances,
                app_cpu_percent: app_cpu,
                app_memory_mb: app_mem,
            });
            while hist.len() > history_limit {
                hist.pop_front();
            }
        }

        if let Ok(mut t) = self.telemetry.write() {
            t.total_scans = t.total_scans.saturating_add(1);
            t.last_scan_duration_ms = duration_ms;
            t.cumulative_scan_duration_ms =
                t.cumulative_scan_duration_ms.saturating_add(duration_ms);
            t.consecutive_errors = 0;
            t.app_cpu_percent = app_cpu;
            t.app_memory_mb = app_mem;
            t.last_scanned_at = Some(scanned_at);
        }

        Ok(snapshot)
    }

    /// Verifies that `pid` still belongs to the exact same Roblox process instance
    /// (matching `start_time_secs` and, if provided, `exe_path`) to prevent PID reuse accidents.
    pub fn verify_process_identity(
        &self,
        pid: u32,
        expected_start_time: Option<u64>,
        expected_exe_path: Option<&str>,
    ) -> Result<RobloxProcessInfo, AppError> {
        let mut system = self.system.lock().map_err(|_| {
            AppError::StateLock("No se pudo bloquear el monitor para validar identidad".into())
        })?;
        let sys_pid = Pid::from_u32(pid);
        system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&[sys_pid]),
            true,
            ProcessRefreshKind::nothing()
                .with_memory()
                .with_exe(UpdateKind::OnlyIfNotSet),
        );

        let proc_ = system.process(sys_pid).ok_or_else(|| {
            AppError::NotFound(format!(
                "El proceso PID {} ya no existe o terminó antes de ejecutar la acción.",
                pid
            ))
        })?;

        let proc_name = proc_.name().to_string_lossy().to_string();
        if !is_roblox_client_process(&proc_name) {
            return Err(AppError::Validation(format!(
                "Bloqueado por seguridad: el PID {} ahora pertenece a '{}', no a un cliente Roblox.",
                pid, proc_name
            )));
        }

        let actual_start = proc_.start_time();
        if let Some(expected_start) = expected_start_time {
            if expected_start > 0 && actual_start != expected_start {
                return Err(AppError::Validation(format!(
                    "Identidad inválida (posible reutilización de PID {}): fecha de inicio no coincide.",
                    pid
                )));
            }
        }

        let actual_exe = proc_.exe().map(|p| p.to_string_lossy().to_string());
        if let (Some(exp), Some(act)) = (expected_exe_path, actual_exe.as_deref()) {
            if !exp.is_empty() && !exp.eq_ignore_ascii_case(act) {
                return Err(AppError::Validation(format!(
                    "Identidad inválida para PID {}: la ruta del ejecutable cambió.",
                    pid
                )));
            }
        }

        Ok(RobloxProcessInfo {
            pid,
            start_time_secs: actual_start,
            started_at: DateTime::<Utc>::from_timestamp(actual_start as i64, 0)
                .map(|dt| dt.to_rfc3339()),
            instance_id: ProcessIdentity::build_instance_id(pid, actual_start),
            name: proc_name,
            exe_path: actual_exe,
            status: "running".to_string(),
            memory_mb: ((proc_.memory() as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0,
            cpu_percent: 0.0,
            run_time_secs: proc_.run_time(),
            has_window: false,
            window_title: None,
            window_rect: None,
            monitor_index: None,
            is_minimized: false,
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
    use super::{
        compute_adaptive_interval_ms, describe_monitor_state, is_roblox_client_process,
        MonitorContext, ProcessIdentity,
    };

    #[test]
    fn matches_windows_roblox_client_process() {
        assert!(is_roblox_client_process("RobloxPlayerBeta.exe"));
        assert!(is_roblox_client_process("robloxplayerbeta.exe"));
        assert!(!is_roblox_client_process("RobloxStudioBeta.exe"));
        assert!(!is_roblox_client_process("chrome.exe"));
    }

    #[test]
    fn adaptive_interval_pauses_when_minimized_or_shutting_down() {
        let mut ctx = MonitorContext::default();
        assert_eq!(compute_adaptive_interval_ms(&ctx, 2, 0), Some(5_000));
        assert_eq!(compute_adaptive_interval_ms(&ctx, 0, 0), Some(15_000));
        assert_eq!(describe_monitor_state(&ctx, 0, 0), "idle_low_power");

        ctx.monitor_visible = false;
        assert_eq!(compute_adaptive_interval_ms(&ctx, 2, 0), Some(10_000));

        ctx.app_minimized = true;
        assert_eq!(compute_adaptive_interval_ms(&ctx, 2, 0), None);
        assert_eq!(describe_monitor_state(&ctx, 2, 0), "paused_minimized");

        ctx.app_minimized = false;
        assert_eq!(compute_adaptive_interval_ms(&ctx, 2, 2), Some(20_000));
        assert_eq!(describe_monitor_state(&ctx, 2, 2), "error_backoff");

        ctx.shutting_down = true;
        assert_eq!(compute_adaptive_interval_ms(&ctx, 2, 0), None);
    }

    #[test]
    fn builds_stable_process_instance_id() {
        assert_eq!(
            ProcessIdentity::build_instance_id(4242, 1734567890),
            "4242-1734567890"
        );
    }
}
