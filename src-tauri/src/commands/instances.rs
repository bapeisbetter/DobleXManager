use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::database::WorkspaceProfile;
use crate::errors::AppError;
use crate::events::{emit_activity_logged, emit_instances_updated};
use crate::modules::launcher::{
    build_official_roblox_uri, launch_official_roblox_uri, now_iso, LauncherEnvironmentStatus,
    SupervisedInstance, SupervisedInstanceMeta,
};
use crate::modules::win32::{self, CloseProcessResult, GridLayoutOptions, MonitorInfo};
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialLaunchResult {
    pub success: bool,
    pub place_id: i64,
    pub uri: String,
    pub message: String,
}

#[tauri::command]
pub async fn get_launcher_status(
    state: State<'_, AppState>,
) -> Result<LauncherEnvironmentStatus, AppError> {
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let snap = monitor.latest_snapshot();
        manager.status(&snap)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al consultar estado del entorno: {}", err)))
}

/// Lists detected & supervised Roblox instances directly from the centralized
/// `ProcessMonitor` cached snapshot (ZERO duplicate OS scans).
#[tauri::command]
pub async fn list_supervised_instances(
    state: State<'_, AppState>,
) -> Result<Vec<SupervisedInstance>, AppError> {
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let snap = monitor.latest_snapshot();
        manager.list_instances_from_snapshot(&snap)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al listar instancias: {}", err)))?
}

/// Launches a Roblox experience using the official `roblox://` protocol handler.
/// Requires explicit user action and never uses private cookies or bypasses.
#[tauri::command]
pub async fn launch_roblox_experience(
    app: AppHandle,
    state: State<'_, AppState>,
    place_id: i64,
    game_name: Option<String>,
    private_server_id: Option<String>,
    job_id: Option<String>,
) -> Result<OfficialLaunchResult, AppError> {
    let db = state.db.clone();
    let resolved_name = game_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("Place {}", place_id));

    let access_code_ref = if let Some(ref ps_id) = private_server_id {
        let db_read = db.clone();
        let ps_owned = ps_id.clone();
        let servers = tauri::async_runtime::spawn_blocking(move || db_read.list_private_servers(None))
            .await
            .map_err(|err| AppError::Internal(format!("Fallo al consultar servidor privado: {}", err)))??;
        servers
            .into_iter()
            .find(|s| s.id == ps_owned)
            .and_then(|s| s.access_code_ref)
    } else {
        None
    };

    let uri = build_official_roblox_uri(place_id, job_id.as_deref(), access_code_ref.as_deref())?;
    let uri_clone = uri.clone();

    tauri::async_runtime::spawn_blocking(move || launch_official_roblox_uri(&uri_clone))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al abrir Roblox: {}", err)))??;

    let name_log = resolved_name.clone();
    if let Ok(Ok(entry)) = tauri::async_runtime::spawn_blocking(move || {
        let _ = db.touch_game_last_played_by_place_id(place_id);
        db.record_activity(
            "info",
            "launcher",
            &format!(
                "Experiencia '{}' (Place {}) lanzada mediante protocolo oficial roblox://.",
                name_log, place_id
            ),
        )
    })
    .await
    {
        emit_activity_logged(&app, &entry);
    }

    Ok(OfficialLaunchResult {
        success: true,
        place_id,
        uri,
        message: format!("Solicitud oficial enviada al cliente de Roblox para {}.", resolved_name),
    })
}

/// Explicitly marks a verified detected Roblox process as supervised with optional metadata.
#[tauri::command]
pub async fn supervise_process(
    app: AppHandle,
    state: State<'_, AppState>,
    pid: u32,
    start_time_secs: u64,
    account_id: Option<String>,
    account_username: Option<String>,
    game_name: Option<String>,
    place_id: Option<i64>,
) -> Result<Vec<SupervisedInstance>, AppError> {
    let monitor = state.process_monitor.clone();
    let manager = state.instance_manager.clone();
    let db = state.db.clone();

    let (instances, entry) = tauri::async_runtime::spawn_blocking(move || {
        let verified = monitor.verify_process_identity(pid, Some(start_time_secs), None)?;
        let meta = SupervisedInstanceMeta {
            instance_id: verified.instance_id.clone(),
            pid: verified.pid,
            start_time_secs: verified.start_time_secs,
            exe_path: verified.exe_path.clone(),
            origin: "supervised".to_string(),
            account_id,
            account_username,
            game_id: None,
            game_name,
            place_id,
            private_server_id: None,
            private_server_name: None,
            launched_at: now_iso(),
        };
        manager.register_supervised(meta)?;
        let snap = monitor.latest_snapshot();
        let instances = manager.list_instances_from_snapshot(&snap)?;
        let entry = db.record_activity(
            "info",
            "processes",
            &format!(
                "Proceso PID {} (ID {}) marcado bajo supervisión.",
                verified.pid, verified.instance_id
            ),
        )?;
        Ok::<_, AppError>((instances, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al supervisar proceso: {}", err)))??;

    emit_instances_updated(&app, &instances);
    emit_activity_logged(&app, &entry);
    Ok(instances)
}

#[tauri::command]
pub async fn unsupervise_process(
    app: AppHandle,
    state: State<'_, AppState>,
    instance_id: String,
) -> Result<Vec<SupervisedInstance>, AppError> {
    let monitor = state.process_monitor.clone();
    let manager = state.instance_manager.clone();
    let db = state.db.clone();

    let (instances, entry) = tauri::async_runtime::spawn_blocking(move || {
        let _ = manager.unregister_supervised(&instance_id)?;
        let snap = monitor.latest_snapshot();
        let instances = manager.list_instances_from_snapshot(&snap)?;
        let entry = db.record_activity(
            "info",
            "processes",
            &format!("Supervisión finalizada para instancia {}.", instance_id),
        )?;
        Ok::<_, AppError>((instances, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al dejar de supervisar: {}", err)))??;

    emit_instances_updated(&app, &instances);
    emit_activity_logged(&app, &entry);
    Ok(instances)
}

#[tauri::command]
pub async fn focus_instance(
    state: State<'_, AppState>,
    pid: u32,
    start_time_secs: Option<u64>,
) -> Result<bool, AppError> {
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let verified = monitor.verify_process_identity(pid, start_time_secs, None)?;
        win32::focus_window_by_pid(verified.pid)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al enfocar ventana: {}", err)))?
}

#[tauri::command]
pub async fn close_instance(
    app: AppHandle,
    state: State<'_, AppState>,
    pid: u32,
    start_time_secs: Option<u64>,
    force: Option<bool>,
) -> Result<CloseProcessResult, AppError> {
    let monitor = state.process_monitor.clone();
    let manager = state.instance_manager.clone();
    let db = state.db.clone();
    let force_close = force.unwrap_or(false);

    let (result, instances, entry) = tauri::async_runtime::spawn_blocking(move || {
        let verified = monitor.verify_process_identity(pid, start_time_secs, None)?;
        let res = win32::close_process_safely(verified.pid, force_close)?;
        if res.closed {
            let _ = manager.unregister_supervised(&verified.instance_id);
        }
        let snap = monitor.scan_roblox_processes()?;
        let instances = manager.list_instances_from_snapshot(&snap)?;
        let level = if res.closed { "info" } else { "warn" };
        let entry = db.record_activity(level, "processes", &res.message)?;
        Ok::<_, AppError>((res, instances, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al cerrar instancia: {}", err)))??;

    emit_instances_updated(&app, &instances);
    emit_activity_logged(&app, &entry);
    Ok(result)
}

#[tauri::command]
pub async fn close_all_instances(
    app: AppHandle,
    state: State<'_, AppState>,
    force: Option<bool>,
) -> Result<usize, AppError> {
    let monitor = state.process_monitor.clone();
    let manager = state.instance_manager.clone();
    let db = state.db.clone();
    let force_close = force.unwrap_or(false);

    let (closed_count, instances, entry) = tauri::async_runtime::spawn_blocking(move || {
        let snap = monitor.latest_snapshot();
        let mut closed = 0usize;
        for proc_info in &snap.processes {
            if monitor
                .verify_process_identity(proc_info.pid, Some(proc_info.start_time_secs), None)
                .is_ok()
            {
                if let Ok(res) = win32::close_process_safely(proc_info.pid, force_close) {
                    if res.closed {
                        closed += 1;
                        let _ = manager.unregister_supervised(&proc_info.instance_id);
                    }
                }
            }
        }
        let after = monitor.scan_roblox_processes()?;
        let instances = manager.list_instances_from_snapshot(&after)?;
        let entry = db.record_activity(
            "info",
            "processes",
            &format!(
                "Cierre masivo ejecutado ({}): {} instancia(s) cerradas.",
                if force_close { "forzado" } else { "gradual" },
                closed
            ),
        )?;
        Ok::<_, AppError>((closed, instances, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al cerrar instancias: {}", err)))??;

    emit_instances_updated(&app, &instances);
    emit_activity_logged(&app, &entry);
    Ok(closed_count)
}

#[tauri::command]
pub async fn get_monitors() -> Result<Vec<MonitorInfo>, AppError> {
    tauri::async_runtime::spawn_blocking(win32::enumerate_monitors)
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al enumerar monitores: {}", err)))
}

#[tauri::command]
pub async fn apply_instances_grid_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    options: GridLayoutOptions,
) -> Result<usize, AppError> {
    let monitor = state.process_monitor.clone();
    let manager = state.instance_manager.clone();
    let db = state.db.clone();

    let (count, entry) = tauri::async_runtime::spawn_blocking(move || {
        let snap = monitor.latest_snapshot();
        let pids: Vec<u32> = snap.processes.iter().map(|p| p.pid).collect();
        if pids.is_empty() {
            return Ok::<_, AppError>((0usize, None));
        }

        // Capture current positions so the user can restore them later.
        let previous = win32::capture_window_positions(&pids);
        manager.save_previous_window_rects(previous);

        let moved = win32::apply_grid_layout(&pids, &options)?;
        let entry = db.record_activity(
            "info",
            "workspace",
            &format!("Distribución de ventanas aplicada a {} ventana(s).", moved),
        )?;
        Ok((moved, Some(entry)))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al aplicar distribución: {}", err)))??;

    if let Some(entry) = entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(count)
}

#[tauri::command]
pub async fn restore_previous_window_layout(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, AppError> {
    let manager = state.instance_manager.clone();
    let db = state.db.clone();

    let (restored, entry) = tauri::async_runtime::spawn_blocking(move || {
        let saved = manager.get_previous_window_rects();
        if saved.is_empty() {
            return Err(AppError::Validation(
                "No hay una disposición previa guardada para restaurar.".into(),
            ));
        }
        let restored = win32::restore_window_positions(&saved)?;
        let entry = db.record_activity(
            "info",
            "workspace",
            &format!("Disposición anterior restaurada en {} ventana(s).", restored),
        )?;
        Ok::<_, AppError>((restored, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al restaurar ventanas: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(restored)
}

#[tauri::command]
pub async fn list_workspace_profiles(
    state: State<'_, AppState>,
) -> Result<Vec<WorkspaceProfile>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_workspace_profiles())
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al listar perfiles de workspace: {}", err)))?
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn create_workspace_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
    expected_windows: i64,
    layout_mode: String,
    cols: Option<i64>,
    rows: Option<i64>,
    monitor_index: Option<i64>,
    span_all_monitors: bool,
    gap: i64,
    margin: i64,
) -> Result<WorkspaceProfile, AppError> {
    let db = state.db.clone();
    let (profile, entry) = tauri::async_runtime::spawn_blocking(move || {
        let profile = db.create_workspace_profile(
            &name,
            description.as_deref(),
            expected_windows,
            &layout_mode,
            cols,
            rows,
            monitor_index,
            span_all_monitors,
            gap,
            margin,
        )?;
        let entry = db.record_activity(
            "info",
            "workspace",
            &format!("Perfil de escritorio '{}' guardado.", profile.name),
        )?;
        Ok::<_, AppError>((profile, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al crear perfil de workspace: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(profile)
}

#[tauri::command]
pub async fn delete_workspace_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (deleted, entry) = tauri::async_runtime::spawn_blocking(move || {
        let deleted = db.delete_workspace_profile(&id)?;
        let entry = if deleted {
            Some(db.record_activity(
                "info",
                "workspace",
                "Perfil de escritorio eliminado.",
            )?)
        } else {
            None
        };
        Ok::<_, AppError>((deleted, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar perfil de workspace: {}", err)))??;

    if let Some(entry) = entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(deleted)
}

#[tauri::command]
pub async fn confirm_app_close(
    app: AppHandle,
    state: State<'_, AppState>,
    close_instances: bool,
) -> Result<(), AppError> {
    state.process_monitor.mark_shutting_down();
    if close_instances {
        let _ = close_all_instances(app.clone(), state.clone(), Some(false)).await;
    }
    state.instance_manager.set_force_close(true);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    } else {
        app.exit(0);
    }
    Ok(())
}

#[tauri::command]
pub async fn minimize_instance(
    state: State<'_, AppState>,
    pid: u32,
    start_time_secs: Option<u64>,
) -> Result<bool, AppError> {
    if let Some(expected_start) = start_time_secs {
        if !state.process_monitor.verify_process_identity(pid, expected_start) {
            return Err(AppError::Validation(format!(
                "El PID {} ya no coincide con el proceso original (protección anti-reutilización).",
                pid
            )));
        }
    }
    tauri::async_runtime::spawn_blocking(move || crate::modules::win32::minimize_process_window(pid))
        .await
        .map_err(|e| AppError::Internal(format!("Error al minimizar ventana: {}", e)))?
}

#[tauri::command]
pub async fn restore_instance(
    state: State<'_, AppState>,
    pid: u32,
    start_time_secs: Option<u64>,
) -> Result<bool, AppError> {
    if let Some(expected_start) = start_time_secs {
        if !state.process_monitor.verify_process_identity(pid, expected_start) {
            return Err(AppError::Validation(format!(
                "El PID {} ya no coincide con el proceso original (protección anti-reutilización).",
                pid
            )));
        }
    }
    tauri::async_runtime::spawn_blocking(move || crate::modules::win32::restore_process_window(pid))
        .await
        .map_err(|e| AppError::Internal(format!("Error al restaurar ventana: {}", e)))?
}
