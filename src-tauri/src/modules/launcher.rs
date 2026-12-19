use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use chrono::Utc;
use serde::{Deserialize, Serialize};

use crate::errors::AppError;
use crate::modules::process_monitor::{ProcessSnapshot, RobloxProcessInfo};
use crate::modules::win32::{SavedWindowRect, ScreenRect};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupervisedInstanceMeta {
    pub instance_id: String,
    pub pid: u32,
    pub start_time_secs: u64,
    pub exe_path: Option<String>,
    /// `"launched"` | `"supervised"`
    pub origin: String,
    pub account_id: Option<String>,
    pub account_username: Option<String>,
    pub game_id: Option<String>,
    pub game_name: Option<String>,
    pub place_id: Option<i64>,
    pub private_server_id: Option<String>,
    pub private_server_name: Option<String>,
    pub launched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupervisedInstance {
    pub pid: u32,
    pub start_time_secs: u64,
    pub started_at: Option<String>,
    pub instance_id: String,
    pub name: String,
    pub exe_path: Option<String>,
    pub status: String,
    pub memory_mb: f64,
    pub cpu_percent: f32,
    pub run_time_secs: u64,
    pub has_window: bool,
    pub window_title: Option<String>,
    pub window_rect: Option<ScreenRect>,
    pub monitor_index: Option<usize>,
    pub is_minimized: bool,
    /// `"detected"` | `"supervised"` | `"launched"`
    pub origin: String,
    pub managed: bool,
    pub account_id: Option<String>,
    pub account_username: Option<String>,
    pub game_id: Option<String>,
    pub game_name: Option<String>,
    pub place_id: Option<i64>,
    pub private_server_id: Option<String>,
    pub private_server_name: Option<String>,
    pub launched_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherEnvironmentStatus {
    pub launch_mode: String,
    pub roblox_exe_path: Option<String>,
    pub active_detected_count: usize,
    pub active_supervised_count: usize,
    pub has_saved_window_layout: bool,
}

/// Manages supervised process metadata keyed by `instance_id` (`pid-start_time_secs`)
/// and stores previous window positions for Workspace Manager undo/restore.
///
/// Crucially, `InstanceManager` NEVER triggers its own `sysinfo` scan; it projects
/// metadata onto the centralized `ProcessSnapshot` owned by `ProcessMonitor`.
pub struct InstanceManager {
    tracked: Mutex<HashMap<String, SupervisedInstanceMeta>>,
    previous_window_rects: Mutex<Vec<SavedWindowRect>>,
    force_close: AtomicBool,
}

impl InstanceManager {
    pub fn new() -> Self {
        Self {
            tracked: Mutex::new(HashMap::new()),
            previous_window_rects: Mutex::new(Vec::new()),
            force_close: AtomicBool::new(false),
        }
    }

    pub fn set_force_close(&self, value: bool) {
        self.force_close.store(value, Ordering::SeqCst);
    }

    pub fn is_force_close(&self) -> bool {
        self.force_close.load(Ordering::SeqCst)
    }

    pub fn register_supervised(&self, meta: SupervisedInstanceMeta) -> Result<(), AppError> {
        let mut map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        map.insert(meta.instance_id.clone(), meta);
        Ok(())
    }

    pub fn unregister_supervised(
        &self,
        instance_id: &str,
    ) -> Result<Option<SupervisedInstanceMeta>, AppError> {
        let mut map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        Ok(map.remove(instance_id))
    }

    pub fn save_previous_window_rects(&self, rects: Vec<SavedWindowRect>) {
        if let Ok(mut guard) = self.previous_window_rects.lock() {
            if !rects.is_empty() {
                *guard = rects;
            }
        }
    }

    pub fn get_previous_window_rects(&self) -> Vec<SavedWindowRect> {
        self.previous_window_rects
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn has_saved_window_rects(&self) -> bool {
        self.previous_window_rects
            .lock()
            .map(|g| !g.is_empty())
            .unwrap_or(false)
    }

    /// Projects tracked metadata onto a centralized `ProcessSnapshot` without rescanning the OS.
    pub fn list_instances_from_snapshot(
        &self,
        snapshot: &ProcessSnapshot,
    ) -> Result<Vec<SupervisedInstance>, AppError> {
        let live_ids: HashSet<&str> = snapshot
            .processes
            .iter()
            .map(|p| p.instance_id.as_str())
            .collect();

        let mut map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        map.retain(|id, _| live_ids.contains(id.as_str()));

        let instances = snapshot
            .processes
            .iter()
            .map(|proc_info: &RobloxProcessInfo| {
                let meta = map.get(&proc_info.instance_id).cloned();
                let origin = meta
                    .as_ref()
                    .map(|m| m.origin.clone())
                    .unwrap_or_else(|| "detected".to_string());
                SupervisedInstance {
                    pid: proc_info.pid,
                    start_time_secs: proc_info.start_time_secs,
                    started_at: proc_info.started_at.clone(),
                    instance_id: proc_info.instance_id.clone(),
                    name: proc_info.name.clone(),
                    exe_path: proc_info.exe_path.clone(),
                    status: proc_info.status.clone(),
                    memory_mb: proc_info.memory_mb,
                    cpu_percent: proc_info.cpu_percent,
                    run_time_secs: proc_info.run_time_secs,
                    has_window: proc_info.has_window,
                    window_title: proc_info.window_title.clone(),
                    window_rect: proc_info.window_rect,
                    monitor_index: proc_info.monitor_index,
                    is_minimized: proc_info.is_minimized,
                    origin,
                    managed: meta.is_some(),
                    account_id: meta.as_ref().and_then(|m| m.account_id.clone()),
                    account_username: meta.as_ref().and_then(|m| m.account_username.clone()),
                    game_id: meta.as_ref().and_then(|m| m.game_id.clone()),
                    game_name: meta.as_ref().and_then(|m| m.game_name.clone()),
                    place_id: meta.as_ref().and_then(|m| m.place_id),
                    private_server_id: meta.as_ref().and_then(|m| m.private_server_id.clone()),
                    private_server_name: meta.as_ref().and_then(|m| m.private_server_name.clone()),
                    launched_at: meta.as_ref().map(|m| m.launched_at.clone()),
                }
            })
            .collect();

        Ok(instances)
    }

    pub fn active_supervised_count(&self, snapshot: &ProcessSnapshot) -> usize {
        let live_ids: HashSet<&str> = snapshot
            .processes
            .iter()
            .map(|p| p.instance_id.as_str())
            .collect();
        self.tracked
            .lock()
            .map(|map| {
                map.keys()
                    .filter(|id| live_ids.contains(id.as_str()))
                    .count()
            })
            .unwrap_or(0)
    }

    pub fn status(&self, snapshot: &ProcessSnapshot) -> LauncherEnvironmentStatus {
        LauncherEnvironmentStatus {
            launch_mode: "official_protocol".to_string(),
            roblox_exe_path: find_roblox_player_exe().map(|p| p.to_string_lossy().to_string()),
            active_detected_count: snapshot.total_instances,
            active_supervised_count: self.active_supervised_count(snapshot),
            has_saved_window_layout: self.has_saved_window_rects(),
        }
    }
}

impl Default for InstanceManager {
    fn default() -> Self {
        Self::new()
    }
}

/// Locates the standard `RobloxPlayerBeta.exe` installation in `%LOCALAPPDATA%\Roblox\Versions`.
pub fn find_roblox_player_exe() -> Option<PathBuf> {
    let local_app_data = std::env::var_os("LOCALAPPDATA")?;
    let versions_dir = PathBuf::from(local_app_data)
        .join("Roblox")
        .join("Versions");
    let entries = std::fs::read_dir(&versions_dir).ok()?;

    let mut candidates: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            let exe = path.join("RobloxPlayerBeta.exe");
            if exe.is_file() {
                let modified = exe
                    .metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
                candidates.push((modified, exe));
            }
        }
    }

    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    candidates.into_iter().next().map(|(_, p)| p)
}

/// Builds an official `roblox://` deep link URI for explicit user-initiated launch.
/// Uses strictly official protocol parameters without private cookies or AuthTickets.
pub fn build_official_roblox_uri(
    place_id: i64,
    job_id: Option<&str>,
    link_code: Option<&str>,
) -> Result<String, AppError> {
    if place_id <= 0 {
        return Err(AppError::Validation(
            "El placeId debe ser un número entero positivo".into(),
        ));
    }

    let mut uri = format!("roblox://experiences/start?placeId={}", place_id);

    if let Some(code) = link_code.map(str::trim).filter(|s| !s.is_empty()) {
        let clean_code = extract_clean_link_code(code)?;
        uri.push_str("&linkCode=");
        uri.push_str(&clean_code);
    } else if let Some(job) = job_id.map(str::trim).filter(|s| !s.is_empty()) {
        if !job
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err(AppError::Validation(
                "El jobId contiene caracteres inválidos".into(),
            ));
        }
        uri.push_str("&gameInstanceId=");
        uri.push_str(job);
    }

    Ok(uri)
}

fn extract_clean_link_code(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        let parsed = url::Url::parse(trimmed)
            .map_err(|_| AppError::Validation("URL de servidor privado inválida".into()))?;
        let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
        if !host.ends_with("roblox.com") {
            return Err(AppError::Validation(
                "El enlace de servidor privado debe pertenecer a roblox.com".into(),
            ));
        }
        for (k, v) in parsed.query_pairs() {
            if k.eq_ignore_ascii_case("privateServerLinkCode")
                || k.eq_ignore_ascii_case("linkCode")
                || k.eq_ignore_ascii_case("code")
            {
                let val = v.trim();
                if !val.is_empty()
                    && val
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
                {
                    return Ok(val.to_string());
                }
            }
        }
        return Err(AppError::Validation(
            "No se encontró un código de servidor privado válido en la URL".into(),
        ));
    }

    if trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        Ok(trimmed.to_string())
    } else {
        Err(AppError::Validation(
            "El código de servidor privado contiene caracteres no permitidos".into(),
        ))
    }
}

/// Launches the official Roblox client via the OS protocol handler (`roblox://`).
/// Requires explicit user action; never bypasses client restrictions or injects tokens.
#[cfg(windows)]
pub fn launch_official_roblox_uri(uri: &str) -> Result<(), AppError> {
    if !uri.starts_with("roblox://") {
        return Err(AppError::Validation(
            "Solo se permite abrir URIs oficiales con esquema roblox://".into(),
        ));
    }

    let status = Command::new("cmd")
        .args(["/C", "start", "", uri])
        .status()
        .map_err(|err| {
            AppError::Launcher(format!(
                "No se pudo invocar el protocolo oficial roblox:// en Windows: {}",
                err
            ))
        })?;

    if !status.success() {
        return Err(AppError::Launcher(
            "Windows no pudo abrir el protocolo roblox://. Verifica que Roblox esté instalado en %LOCALAPPDATA%\\Roblox\\Versions."
                .into(),
        ));
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn launch_official_roblox_uri(uri: &str) -> Result<(), AppError> {
    if !uri.starts_with("roblox://") {
        return Err(AppError::Validation(
            "Solo se permite abrir URIs oficiales con esquema roblox://".into(),
        ));
    }
    Err(AppError::Launcher(
        "El lanzamiento del cliente de escritorio de Roblox solo está disponible en Windows."
            .into(),
    ))
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

#[cfg(test)]
mod tests {
    use super::{build_official_roblox_uri, InstanceManager, SupervisedInstanceMeta};
    use crate::modules::process_monitor::{ProcessIdentity, ProcessSnapshot, RobloxProcessInfo};

    #[test]
    fn builds_official_roblox_uris_and_rejects_invalid_inputs() {
        let base = build_official_roblox_uri(2753915549, None, None).expect("base uri");
        assert_eq!(base, "roblox://experiences/start?placeId=2753915549");

        let with_job =
            build_official_roblox_uri(2753915549, Some("abc-123_XYZ"), None).expect("job uri");
        assert_eq!(
            with_job,
            "roblox://experiences/start?placeId=2753915549&gameInstanceId=abc-123_XYZ"
        );

        let with_url = build_official_roblox_uri(
            2753915549,
            None,
            Some("https://www.roblox.com/games/2753915549?privateServerLinkCode=99887766"),
        )
        .expect("private server uri");
        assert_eq!(
            with_url,
            "roblox://experiences/start?placeId=2753915549&linkCode=99887766"
        );

        assert!(build_official_roblox_uri(0, None, None).is_err());
        assert!(build_official_roblox_uri(100, Some("bad;cmd"), None).is_err());
        assert!(build_official_roblox_uri(100, None, Some("https://evil.example/x")).is_err());
    }

    #[test]
    fn projects_supervised_metadata_by_instance_id_without_pid_reuse_collision() {
        let mgr = InstanceManager::new();
        let id1 = ProcessIdentity::build_instance_id(5000, 1700000001);
        mgr.register_supervised(SupervisedInstanceMeta {
            instance_id: id1.clone(),
            pid: 5000,
            start_time_secs: 1700000001,
            exe_path: Some("C:\\Roblox\\RobloxPlayerBeta.exe".into()),
            origin: "supervised".into(),
            account_id: None,
            account_username: Some("PlayerOne".into()),
            game_id: None,
            game_name: Some("Blox Fruits".into()),
            place_id: Some(2753915549),
            private_server_id: None,
            private_server_name: None,
            launched_at: "2026-01-01T00:00:00Z".into(),
        })
        .expect("register");

        // Same PID 5000, DIFFERENT start_time_secs -> must NOT inherit PlayerOne metadata!
        let reused_snapshot = ProcessSnapshot {
            scanned_at: "2026-01-01T01:00:00Z".into(),
            total_instances: 1,
            total_memory_mb: 512.0,
            total_cpu_percent: 4.5,
            scan_duration_ms: 8,
            cpu_normalization_cores: 8,
            processes: vec![RobloxProcessInfo {
                pid: 5000,
                start_time_secs: 1700099999,
                started_at: None,
                instance_id: ProcessIdentity::build_instance_id(5000, 1700099999),
                name: "RobloxPlayerBeta.exe".into(),
                exe_path: None,
                status: "running".into(),
                memory_mb: 512.0,
                cpu_percent: 4.5,
                run_time_secs: 10,
                has_window: true,
                window_title: Some("Roblox".into()),
                window_rect: None,
                monitor_index: Some(0),
                is_minimized: false,
            }],
        };

        let list = mgr
            .list_instances_from_snapshot(&reused_snapshot)
            .expect("list");
        assert_eq!(list.len(), 1);
        assert!(!list[0].managed);
        assert_eq!(list[0].origin, "detected");
        assert!(list[0].account_username.is_none());
    }
}
