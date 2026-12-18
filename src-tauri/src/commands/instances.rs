use chrono::Utc;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::errors::AppError;
use crate::events::{emit_activity_logged, emit_instances_updated};
use crate::modules::launcher::{
    build_place_launcher_url, generate_browser_tracker_id, parse_private_server_ref,
    spawn_roblox_client, MultiInstanceStatus, PrivateServerRefKind, SupervisedInstance,
    SupervisedInstanceMeta,
};
use crate::modules::win32::{self, GridLayoutOptions, MonitorInfo};
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchAccountResult {
    pub account_id: String,
    pub username: String,
    pub success: bool,
    pub pid: Option<u32>,
    pub message: String,
}

#[tauri::command]
pub async fn get_multi_instance_status(
    state: State<'_, AppState>,
) -> Result<MultiInstanceStatus, AppError> {
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || manager.status(&monitor))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al consultar estado multi-instancia: {}", err)))
}

#[tauri::command]
pub async fn list_supervised_instances(
    state: State<'_, AppState>,
) -> Result<Vec<SupervisedInstance>, AppError> {
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    tauri::async_runtime::spawn_blocking(move || manager.list_supervised_instances(&monitor))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al listar instancias supervisadas: {}", err)))?
}

async fn launch_single_account(
    app: &AppHandle,
    state: &AppState,
    account_id: &str,
    place_id: i64,
    game_id: Option<String>,
    game_name: String,
    private_server_id: Option<String>,
    private_server_name: Option<String>,
    access_code_ref: Option<String>,
    job_id: Option<String>,
) -> LaunchAccountResult {
    let db_read = state.db.clone();
    let vault_read = state.vault.clone();
    let acc_id_owned = account_id.to_string();

    let loaded = tauri::async_runtime::spawn_blocking(move || {
        let acc = db_read
            .get_account_by_id(&acc_id_owned)?
            .ok_or_else(|| AppError::NotFound("Cuenta no encontrada".into()))?;
        let cred_ref = acc
            .credential_ref
            .as_deref()
            .ok_or_else(|| AppError::Credential("La cuenta no tiene cookie protegida".into()))?;
        let cookie = vault_read.load_secret(cred_ref)?;
        Ok::<_, AppError>((acc, cookie))
    })
    .await;

    let (account, cookie) = match loaded {
        Ok(Ok(pair)) => pair,
        Ok(Err(err)) => {
            return LaunchAccountResult {
                account_id: account_id.to_string(),
                username: String::new(),
                success: false,
                pid: None,
                message: err.to_string(),
            };
        }
        Err(err) => {
            return LaunchAccountResult {
                account_id: account_id.to_string(),
                username: String::new(),
                success: false,
                pid: None,
                message: format!("Error interno al cargar cuenta: {}", err),
            };
        }
    };

    // Resolve private server linkCode if provided
    let mut resolved_place_id = place_id;
    let mut resolved_link_code: Option<String> = None;

    if let Some(ref raw_code) = access_code_ref {
        match parse_private_server_ref(raw_code) {
            Ok(PrivateServerRefKind::DirectLinkCode(code)) => {
                resolved_link_code = Some(code);
            }
            Ok(PrivateServerRefKind::ShareCode(share_code)) => {
                match state
                    .roblox_api
                    .resolve_private_server_share_link(&share_code, &cookie)
                    .await
                {
                    Ok(resolved) => {
                        resolved_place_id = resolved.place_id;
                        resolved_link_code = Some(resolved.link_code);
                    }
                    Err(err) => {
                        return LaunchAccountResult {
                            account_id: account.id,
                            username: account.username,
                            success: false,
                            pid: None,
                            message: err.to_string(),
                        };
                    }
                }
            }
            Err(err) => {
                return LaunchAccountResult {
                    account_id: account.id,
                    username: account.username,
                    success: false,
                    pid: None,
                    message: err.to_string(),
                };
            }
        }
    }

    // Request fresh single-use AuthTicket
    let ticket = match state.roblox_api.get_auth_ticket(&cookie).await {
        Ok(t) => t,
        Err(err) => {
            return LaunchAccountResult {
                account_id: account.id,
                username: account.username,
                success: false,
                pid: None,
                message: err.to_string(),
            };
        }
    };

    let tracker_id = generate_browser_tracker_id();
    let place_launcher_url = build_place_launcher_url(
        resolved_place_id,
        resolved_link_code.as_deref(),
        job_id.as_deref(),
        tracker_id,
    );

    let spawn_res = tauri::async_runtime::spawn_blocking(move || {
        spawn_roblox_client(&ticket, &place_launcher_url, tracker_id)
    })
    .await;

    let pid = match spawn_res {
        Ok(Ok(pid)) => pid,
        Ok(Err(err)) => {
            return LaunchAccountResult {
                account_id: account.id,
                username: account.username,
                success: false,
                pid: None,
                message: err.to_string(),
            };
        }
        Err(err) => {
            return LaunchAccountResult {
                account_id: account.id,
                username: account.username,
                success: false,
                pid: None,
                message: format!("Error al iniciar proceso Roblox: {}", err),
            };
        }
    };

    let meta = SupervisedInstanceMeta {
        account_id: account.id.clone(),
        account_username: account.username.clone(),
        game_id,
        game_name: game_name.clone(),
        place_id: resolved_place_id,
        private_server_id,
        private_server_name: private_server_name.clone(),
        access_code_ref,
        launched_at: Utc::now().to_rfc3339(),
    };

    let _ = state.instance_manager.register_instance(pid, meta);

    let db_touch = state.db.clone();
    let acc_id_touch = account.id.clone();
    let acc_user_log = account.username.clone();
    let target_label = private_server_name
        .as_deref()
        .map(|ps| format!("{} [{}]", game_name, ps))
        .unwrap_or_else(|| game_name.clone());

    if let Ok(Ok(entry)) = tauri::async_runtime::spawn_blocking(move || {
        let _ = db_touch.touch_account_last_used(&acc_id_touch);
        let _ = db_touch.touch_game_last_played_by_place_id(resolved_place_id);
        db_touch.record_activity(
            "info",
            "launcher",
            &format!(
                "Instancia lanzada (PID {}) para @{} en {}.",
                pid, acc_user_log, target_label
            ),
        )
    })
    .await
    {
        emit_activity_logged(app, &entry);
    }

    LaunchAccountResult {
        account_id: account.id,
        username: account.username,
        success: true,
        pid: Some(pid),
        message: format!("Instancia iniciada (PID {}).", pid),
    }
}

#[tauri::command]
pub async fn launch_roblox_instances(
    app: AppHandle,
    state: State<'_, AppState>,
    account_ids: Vec<String>,
    place_id: i64,
    game_id: Option<String>,
    game_name: Option<String>,
    private_server_id: Option<String>,
    job_id: Option<String>,
) -> Result<Vec<LaunchAccountResult>, AppError> {
    if account_ids.is_empty() {
        return Err(AppError::Validation(
            "Selecciona al menos una cuenta para lanzar Roblox".into(),
        ));
    }
    if place_id <= 0 {
        return Err(AppError::Validation("El Place ID debe ser positivo".into()));
    }

    let db = state.db.clone();
    let ps_id_clone = private_server_id.clone();
    let game_id_clone = game_id.clone();

    let (resolved_game_name, ps_name, ps_code) =
        tauri::async_runtime::spawn_blocking(move || {
            let mut g_name = game_name.unwrap_or_default().trim().to_string();
            if g_name.is_empty() {
                if let Some(ref gid) = game_id_clone {
                    if let Some(g) = db.get_game_by_id(gid)? {
                        g_name = g.name;
                    }
                }
            }
            if g_name.is_empty() {
                g_name = format!("Place {}", place_id);
            }

            let (ps_n, ps_c) = if let Some(ref psid) = ps_id_clone {
                if let Some(ps) = db.get_private_server_by_id(psid)? {
                    (Some(ps.name), ps.access_code_ref)
                } else {
                    return Err(AppError::NotFound("Servidor privado no encontrado".into()));
                }
            } else {
                (None, None)
            };

            Ok::<_, AppError>((g_name, ps_n, ps_c))
        })
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al resolver destino de lanzamiento: {}", err)))??;

    let mut results = Vec::with_capacity(account_ids.len());
    for (idx, acc_id) in account_ids.iter().enumerate() {
        if idx > 0 {
            // Brief stagger between multi-instance launches for Roblox client initialization
            tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
        }
        let res = launch_single_account(
            &app,
            &state,
            acc_id,
            place_id,
            game_id.clone(),
            resolved_game_name.clone(),
            private_server_id.clone(),
            ps_name.clone(),
            ps_code.clone(),
            job_id.clone(),
        )
        .await;
        results.push(res);
    }

    // Emit updated supervised instances list
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    if let Ok(Ok(instances)) =
        tauri::async_runtime::spawn_blocking(move || manager.list_supervised_instances(&monitor))
            .await
    {
        emit_instances_updated(&app, &instances);
    }

    Ok(results)
}

#[tauri::command]
pub async fn focus_instance(pid: u32) -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(move || win32::focus_window_by_pid(pid))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al enfocar ventana: {}", err)))?
}

#[tauri::command]
pub async fn relaunch_instance(
    app: AppHandle,
    state: State<'_, AppState>,
    pid: u32,
) -> Result<LaunchAccountResult, AppError> {
    let manager = state.instance_manager.clone();
    let meta = tauri::async_runtime::spawn_blocking(move || {
        let meta = manager
            .get_meta(pid)?
            .ok_or_else(|| {
                AppError::NotFound(
                    "Solo se pueden relanzar instancias iniciadas desde Doble X Manager".into(),
                )
            })?;
        let _ = win32::close_process_by_pid(pid);
        let _ = manager.unregister_instance(pid);
        Ok::<_, AppError>(meta)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al cerrar instancia previa: {}", err)))??;

    tokio::time::sleep(std::time::Duration::from_millis(700)).await;

    let res = launch_single_account(
        &app,
        &state,
        &meta.account_id,
        meta.place_id,
        meta.game_id,
        meta.game_name,
        meta.private_server_id,
        meta.private_server_name,
        meta.access_code_ref,
        None,
    )
    .await;

    let manager_after = state.instance_manager.clone();
    let monitor_after = state.process_monitor.clone();
    if let Ok(Ok(instances)) = tauri::async_runtime::spawn_blocking(move || {
        manager_after.list_supervised_instances(&monitor_after)
    })
    .await
    {
        emit_instances_updated(&app, &instances);
    }

    Ok(res)
}

#[tauri::command]
pub async fn close_instance(
    app: AppHandle,
    state: State<'_, AppState>,
    pid: u32,
) -> Result<bool, AppError> {
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    let db = state.db.clone();

    let (closed, instances, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let ok = win32::close_process_by_pid(pid)?;
        let _ = manager.unregister_instance(pid);
        let list = manager.list_supervised_instances(&monitor)?;
        let log = db.record_activity(
            "info",
            "launcher",
            &format!("Instancia Roblox PID {} cerrada desde Overview.", pid),
        )?;
        Ok::<_, AppError>((ok, list, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al cerrar instancia: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    emit_instances_updated(&app, &instances);
    Ok(closed)
}

#[tauri::command]
pub async fn close_all_instances(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, AppError> {
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    let db = state.db.clone();

    let (closed_count, instances, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let current = manager.list_supervised_instances(&monitor)?;
        let mut closed = 0usize;
        for inst in current {
            if win32::close_process_by_pid(inst.pid).unwrap_or(false) {
                closed += 1;
            }
            let _ = manager.unregister_instance(inst.pid);
        }
        let list = manager.list_supervised_instances(&monitor)?;
        let log = db.record_activity(
            "info",
            "launcher",
            &format!("Cierre masivo ejecutado: {} instancia(s) cerrada(s).", closed),
        )?;
        Ok::<_, AppError>((closed, list, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al cerrar todas las instancias: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    emit_instances_updated(&app, &instances);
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
    let manager = state.instance_manager.clone();
    let monitor = state.process_monitor.clone();
    let db = state.db.clone();

    let (positioned, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let instances = manager.list_supervised_instances(&monitor)?;
        let pids: Vec<u32> = instances.iter().map(|i| i.pid).collect();
        let count = win32::apply_grid_layout(&pids, &options)?;
        let log = db.record_activity(
            "info",
            "win32",
            &format!("Grid layout aplicado a {} ventana(s) de Roblox.", count),
        )?;
        Ok::<_, AppError>((count, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al aplicar grid layout: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(positioned)
}

#[tauri::command]
pub async fn confirm_app_close(
    app: AppHandle,
    state: State<'_, AppState>,
    close_instances: bool,
) -> Result<(), AppError> {
    if close_instances {
        let manager = state.instance_manager.clone();
        let monitor = state.process_monitor.clone();
        let _ = tauri::async_runtime::spawn_blocking(move || {
            if let Ok(current) = manager.list_supervised_instances(&monitor) {
                for inst in current {
                    let _ = win32::close_process_by_pid(inst.pid);
                }
            }
        })
        .await;
    }

    state.instance_manager.set_force_close(true);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.destroy();
    }
    Ok(())
}
