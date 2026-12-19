use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::Utc;
use serde::{Deserialize, Serialize};

use crate::errors::AppError;
use crate::modules::process_monitor::{ProcessMonitor, RobloxProcessInfo};
use crate::modules::win32::{self, MultiInstanceGuard};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupervisedInstanceMeta {
    pub account_id: String,
    pub account_username: String,
    pub game_id: Option<String>,
    pub game_name: String,
    pub place_id: i64,
    pub private_server_id: Option<String>,
    pub private_server_name: Option<String>,
    pub access_code_ref: Option<String>,
    pub launched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupervisedInstance {
    pub pid: u32,
    pub name: String,
    pub memory_mb: f64,
    pub cpu_percent: f32,
    pub run_time_secs: u64,
    pub has_window: bool,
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
pub struct MultiInstanceStatus {
    pub guard_state: String,
    pub roblox_exe_path: Option<String>,
    pub active_supervised_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PrivateServerRefKind {
    DirectLinkCode(String),
    ShareCode(String),
}

pub struct InstanceManager {
    guard: MultiInstanceGuard,
    tracked: Mutex<HashMap<u32, SupervisedInstanceMeta>>,
    force_close: AtomicBool,
}

impl InstanceManager {
    pub fn new() -> Self {
        Self {
            guard: MultiInstanceGuard::start(),
            tracked: Mutex::new(HashMap::new()),
            force_close: AtomicBool::new(false),
        }
    }

    pub fn guard_state(&self) -> String {
        self.guard.state()
    }

    pub fn set_force_close(&self, value: bool) {
        self.force_close.store(value, Ordering::SeqCst);
    }

    pub fn is_force_close(&self) -> bool {
        self.force_close.load(Ordering::SeqCst)
    }

    pub fn register_instance(&self, pid: u32, meta: SupervisedInstanceMeta) -> Result<(), AppError> {
        let mut map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        map.insert(pid, meta);
        Ok(())
    }

    pub fn get_meta(&self, pid: u32) -> Result<Option<SupervisedInstanceMeta>, AppError> {
        let map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        Ok(map.get(&pid).cloned())
    }

    pub fn unregister_instance(&self, pid: u32) -> Result<Option<SupervisedInstanceMeta>, AppError> {
        let mut map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        Ok(map.remove(&pid))
    }

    pub fn list_supervised_instances(
        &self,
        monitor: &ProcessMonitor,
    ) -> Result<Vec<SupervisedInstance>, AppError> {
        let snapshot = monitor.scan_roblox_processes()?;
        let live_pids: std::collections::HashSet<u32> =
            snapshot.processes.iter().map(|p| p.pid).collect();

        let mut map = self
            .tracked
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear mapa de instancias".into()))?;
        map.retain(|pid, _| live_pids.contains(pid));

        let instances = snapshot
            .processes
            .into_iter()
            .map(|proc_info: RobloxProcessInfo| {
                let meta = map.get(&proc_info.pid).cloned();
                let has_window = win32::find_main_hwnd_for_pid(proc_info.pid).is_some();
                SupervisedInstance {
                    pid: proc_info.pid,
                    name: proc_info.name,
                    memory_mb: proc_info.memory_mb,
                    cpu_percent: proc_info.cpu_percent,
                    run_time_secs: proc_info.run_time_secs,
                    has_window,
                    managed: meta.is_some(),
                    account_id: meta.as_ref().map(|m| m.account_id.clone()),
                    account_username: meta.as_ref().map(|m| m.account_username.clone()),
                    game_id: meta.as_ref().and_then(|m| m.game_id.clone()),
                    game_name: meta.as_ref().map(|m| m.game_name.clone()),
                    place_id: meta.as_ref().map(|m| m.place_id),
                    private_server_id: meta.as_ref().and_then(|m| m.private_server_id.clone()),
                    private_server_name: meta.as_ref().and_then(|m| m.private_server_name.clone()),
                    launched_at: meta.as_ref().map(|m| m.launched_at.clone()),
                }
            })
            .collect();

        Ok(instances)
    }

    pub fn active_supervised_count(&self, monitor: &ProcessMonitor) -> usize {
        self.list_supervised_instances(monitor)
            .map(|list| list.len())
            .unwrap_or(0)
    }

    pub fn status(&self, monitor: &ProcessMonitor) -> MultiInstanceStatus {
        MultiInstanceStatus {
            guard_state: self.guard_state(),
            roblox_exe_path: find_roblox_player_exe().map(|p| p.to_string_lossy().to_string()),
            active_supervised_count: self.active_supervised_count(monitor),
        }
    }
}

impl Default for InstanceManager {
    fn default() -> Self {
        Self::new()
    }
}

/// Locates the most recently modified `RobloxPlayerBeta.exe` in standard Windows install paths.
pub fn find_roblox_player_exe() -> Option<PathBuf> {
    let mut roots = Vec::new();
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        roots.push(PathBuf::from(local_app).join("Roblox").join("Versions"));
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        roots.push(PathBuf::from(pf).join("Roblox").join("Versions"));
    }
    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        roots.push(PathBuf::from(pf86).join("Roblox").join("Versions"));
    }

    let mut best: Option<(SystemTime, PathBuf)> = None;
    for root in roots {
        let Ok(entries) = std::fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let candidate = entry.path().join("RobloxPlayerBeta.exe");
            if !candidate.is_file() {
                continue;
            }
            let modified = candidate
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or(UNIX_EPOCH);
            if best.as_ref().map(|(t, _)| modified > *t).unwrap_or(true) {
                best = Some((modified, candidate));
            }
        }
    }

    best.map(|(_, path)| path)
}

/// Parses a private server URL or code into either a direct `linkCode` or a modern `share` code.
pub fn parse_private_server_ref(raw: &str) -> Result<PrivateServerRefKind, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "El código o enlace de servidor privado está vacío".into(),
        ));
    }

    if let Ok(parsed) = url::Url::parse(trimmed) {
        let pairs: HashMap<String, String> = parsed
            .query_pairs()
            .map(|(k, v)| (k.to_ascii_lowercase(), v.to_string()))
            .collect();

        if let Some(link_code) = pairs.get("privateserverlinkcode").filter(|v| !v.is_empty()) {
            return Ok(PrivateServerRefKind::DirectLinkCode(link_code.clone()));
        }
        if let Some(code) = pairs.get("code").filter(|v| !v.is_empty()) {
            return Ok(PrivateServerRefKind::ShareCode(code.clone()));
        }
    }

    if trimmed.chars().all(|c| c.is_ascii_digit()) {
        Ok(PrivateServerRefKind::DirectLinkCode(trimmed.to_string()))
    } else if trimmed.len() >= 16 && trimmed.chars().all(|c| c.is_ascii_alphanumeric()) {
        // Modern share link codes are 32-char hex/alphanumeric tokens
        Ok(PrivateServerRefKind::ShareCode(trimmed.to_string()))
    } else {
        Ok(PrivateServerRefKind::DirectLinkCode(trimmed.to_string()))
    }
}

/// Builds the exact PlaceLauncher URL expected by RobloxPlayerBeta.exe.
pub fn build_place_launcher_url(
    place_id: i64,
    link_code: Option<&str>,
    job_id: Option<&str>,
    tracker_id: u64,
) -> String {
    const BASE: &str = "https://assetgame.roblox.com/game/PlaceLauncher.ashx";
    if let Some(code) = link_code.map(str::trim).filter(|s| !s.is_empty()) {
        return format!(
            "{}?request=RequestPrivateGame&placeId={}&linkCode={}",
            BASE, place_id, code
        );
    }
    if let Some(job) = job_id.map(str::trim).filter(|s| !s.is_empty()) {
        return format!(
            "{}?request=RequestGameJob&browserTrackerId={}&placeId={}&gameId={}&isPlayTogetherGame=false",
            BASE, tracker_id, place_id, job
        );
    }
    format!(
        "{}?request=RequestGame&browserTrackerId={}&placeId={}&isPlayTogetherGame=false",
        BASE, tracker_id, place_id
    )
}

pub fn generate_browser_tracker_id() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(100_000_000_000);
    100_000_000_000 + (nanos % 899_999_999_999)
}

/// Spawns `RobloxPlayerBeta.exe` directly with the single-use `AuthTicket`.
/// Never logs or persists the ticket.
pub fn spawn_roblox_client(
    auth_ticket: &str,
    place_launcher_url: &str,
    tracker_id: u64,
) -> Result<u32, AppError> {
    let exe_path = find_roblox_player_exe().ok_or_else(|| {
        AppError::Launcher(
            "No se encontró RobloxPlayerBeta.exe en %LOCALAPPDATA%\\Roblox\\Versions. Instala o abre Roblox una vez primero."
                .into(),
        )
    })?;

    let launch_time_ms = Utc::now().timestamp_millis();

    let child = Command::new(&exe_path)
        .arg("--app")
        .arg("-t")
        .arg(auth_ticket)
        .arg("-j")
        .arg(place_launcher_url)
        .arg("-b")
        .arg(tracker_id.to_string())
        .arg(format!("--launchtime={}", launch_time_ms))
        .arg("--rloc")
        .arg("en_us")
        .arg("--gloc")
        .arg("en_us")
        .spawn()
        .map_err(|err| {
            AppError::Launcher(format!("No se pudo iniciar RobloxPlayerBeta.exe: {}", err))
        })?;

    Ok(child.id())
}

#[cfg(test)]
mod tests {
    use super::{build_place_launcher_url, parse_private_server_ref, PrivateServerRefKind};

    #[test]
    fn builds_public_job_and_private_place_launcher_urls() {
        let pub_url = build_place_launcher_url(4924922222, None, None, 123456);
        assert_eq!(
            pub_url,
            "https://assetgame.roblox.com/game/PlaceLauncher.ashx?request=RequestGame&browserTrackerId=123456&placeId=4924922222&isPlayTogetherGame=false"
        );

        let priv_url = build_place_launcher_url(4924922222, Some("998877"), None, 123456);
        assert_eq!(
            priv_url,
            "https://assetgame.roblox.com/game/PlaceLauncher.ashx?request=RequestPrivateGame&placeId=4924922222&linkCode=998877"
        );

        let job_url = build_place_launcher_url(4924922222, None, Some("abc-job"), 123456);
        assert!(job_url.contains("request=RequestGameJob"));
        assert!(job_url.contains("gameId=abc-job"));
    }

    #[test]
    fn parses_legacy_and_modern_private_server_links() {
        assert_eq!(
            parse_private_server_ref("https://www.roblox.com/games/4924922222?privateServerLinkCode=1234567890")
                .expect("legacy url"),
            PrivateServerRefKind::DirectLinkCode("1234567890".into())
        );

        assert_eq!(
            parse_private_server_ref("https://www.roblox.com/share?code=a1b2c3d4e5f6g7h8i9j0&type=Server")
                .expect("share url"),
            PrivateServerRefKind::ShareCode("a1b2c3d4e5f6g7h8i9j0".into())
        );

        assert_eq!(
            parse_private_server_ref("8877665544").expect("digits"),
            PrivateServerRefKind::DirectLinkCode("8877665544".into())
        );
    }
}
