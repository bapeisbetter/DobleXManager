pub mod commands;
pub mod database;
pub mod errors;
pub mod events;
pub mod modules;

use std::path::PathBuf;
use std::sync::Arc;

use chrono::Utc;
use tauri::Manager;

use database::Database;
use modules::credentials::CredentialVault;
use modules::launcher::InstanceManager;
use modules::oauth::OAuthService;
use modules::logging::init_logging;
use modules::process_monitor::ProcessMonitor;
use modules::roblox_api::RobloxApiClient;

pub struct AppState {
    pub data_dir: PathBuf,
    pub db: Arc<Database>,
    pub vault: Arc<CredentialVault>,
    pub roblox_api: Arc<RobloxApiClient>,
    pub oauth: Arc<OAuthService>,
    pub process_monitor: Arc<ProcessMonitor>,
    pub instance_manager: Arc<InstanceManager>,
    pub started_at: String,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();
    tracing::info!("Iniciando Doble X Manager v{}", env!("CARGO_PKG_VERSION"));

    let result = tauri::Builder::default()
        .setup(|app| {
            let data_dir = app.path().app_data_dir().map_err(|err| {
                tracing::error!("No se pudo resolver app_data_dir: {}", err);
                std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    format!(
                        "No se pudo resolver el directorio de datos de la aplicación: {}",
                        err
                    ),
                )
            })?;

            let db_path = data_dir.join("doble_x_manager.db");
            let db = Database::open(db_path).map_err(|err| {
                tracing::error!("No se pudo inicializar SQLite: {}", err);
                std::io::Error::new(std::io::ErrorKind::Other, err.to_string())
            })?;

            let vault = CredentialVault::new(data_dir.join("vault")).map_err(|err| {
                tracing::error!("No se pudo inicializar bóveda DPAPI: {}", err);
                std::io::Error::new(std::io::ErrorKind::Other, err.to_string())
            })?;

            let roblox_api = RobloxApiClient::new().map_err(|err| {
                tracing::error!("No se pudo inicializar cliente Roblox API: {}", err);
                std::io::Error::new(std::io::ErrorKind::Other, err.to_string())
            })?;

            let oauth = OAuthService::new().map_err(|err| {
                tracing::error!("No se pudo inicializar servicio OAuth 2.0: {}", err);
                std::io::Error::new(std::io::ErrorKind::Other, err.to_string())
            })?;

            let process_monitor = ProcessMonitor::new();
            // Hydrate adaptive monitor settings from SQLite preferences at startup.
            if let Ok(prefs) = db.get_preferences() {
                process_monitor.update_context(|ctx| {
                    for pref in &prefs {
                        match pref.key.as_str() {
                            "process_poll_interval_ms" => {
                                if let Ok(v) = pref.value.parse::<u64>() {
                                    ctx.base_interval_ms = v.clamp(2_000, 60_000);
                                }
                            }
                            "idle_poll_interval_ms" => {
                                if let Ok(v) = pref.value.parse::<u64>() {
                                    ctx.idle_interval_ms = v.clamp(5_000, 120_000);
                                }
                            }
                            "pause_monitor_when_minimized" => {
                                ctx.pause_when_minimized = pref.value == "true";
                            }
                            "auto_scan_processes" => {
                                ctx.auto_scan_enabled = pref.value == "true";
                            }
                            "metrics_history_limit" => {
                                if let Ok(v) = pref.value.parse::<usize>() {
                                    ctx.history_limit = v.clamp(20, 300);
                                }
                            }
                            _ => {}
                        }
                    }
                });
            }

            let instance_manager = InstanceManager::new();

            let _ = db.record_activity(
                "info",
                "system",
                &format!(
                    "Doble X Manager v{} iniciado (monitorización adaptativa activa).",
                    env!("CARGO_PKG_VERSION")
                ),
            );

            let state = AppState {
                data_dir,
                db: Arc::new(db),
                vault: Arc::new(vault),
                roblox_api: Arc::new(roblox_api),
                oauth: Arc::new(oauth),
                process_monitor: Arc::new(process_monitor),
                instance_manager: Arc::new(instance_manager),
                started_at: Utc::now().to_rfc3339(),
            };

            app.manage(state);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    let state = window.state::<AppState>();
                    if state.instance_manager.is_force_close() {
                        state.process_monitor.mark_shutting_down();
                        return;
                    }
                    let confirm_enabled = state
                        .db
                        .get_preference_value("confirm_on_close")
                        .ok()
                        .flatten()
                        .map(|v| v == "true")
                        .unwrap_or(true);
                    if confirm_enabled {
                        // Use cached snapshot — ZERO blocking scan on window close event.
                        let snap = state.process_monitor.latest_snapshot();
                        let active = snap.total_instances;
                        if active > 0 {
                            api.prevent_close();
                            events::emit_close_confirmation_required(window.app_handle(), active);
                            return;
                        }
                    }
                    state.process_monitor.mark_shutting_down();
                }
                tauri::WindowEvent::Focused(focused) => {
                    let state = window.state::<AppState>();
                    let minimized = window.is_minimized().unwrap_or(false);
                    state.process_monitor.update_context(|ctx| {
                        ctx.app_minimized = minimized;
                        if *focused {
                            ctx.app_minimized = false;
                        }
                    });
                }
                tauri::WindowEvent::Resized(_) => {
                    let state = window.state::<AppState>();
                    let minimized = window.is_minimized().unwrap_or(false);
                    state.process_monitor.update_context(|ctx| {
                        ctx.app_minimized = minimized;
                    });
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::get_system_info,
            commands::system::scan_roblox_processes,
            commands::system::get_app_telemetry,
            commands::system::update_monitor_context,
            commands::system::clear_metrics_history,
            commands::system::clear_api_cache,
            commands::system::create_database_backup,
            commands::dashboard::get_dashboard_summary,
            commands::logs::get_activity_logs,
            commands::logs::clear_activity_logs,
            commands::settings::get_app_preferences,
            commands::settings::update_app_preference,
            commands::settings::reset_app_preferences,
            commands::accounts::list_account_groups,
            commands::accounts::create_account_group,
            commands::accounts::update_account_group,
            commands::accounts::delete_account_group,
            commands::accounts::list_accounts,
            commands::accounts::lookup_public_roblox_user,
            commands::accounts::create_account_profile,
            commands::accounts::update_account,
            commands::accounts::delete_account,
            commands::accounts::bulk_assign_account_group,
            commands::accounts::bulk_delete_accounts,
            commands::games::list_games,
            commands::games::lookup_roblox_game,
            commands::games::search_roblox_games,
            commands::games::list_game_public_servers,
            commands::games::create_game,
            commands::games::update_game,
            commands::games::toggle_game_favorite,
            commands::games::delete_game,
            commands::games::list_private_servers,
            commands::games::create_private_server,
            commands::games::update_private_server,
            commands::games::delete_private_server,
            commands::instances::get_launcher_status,
            commands::instances::list_supervised_instances,
            commands::instances::launch_roblox_experience,
            commands::instances::supervise_process,
            commands::instances::unsupervise_process,
            commands::instances::focus_instance,
            commands::instances::close_instance,
            commands::instances::close_all_instances,
            commands::instances::get_monitors,
            commands::instances::apply_instances_grid_layout,
            commands::instances::restore_previous_window_layout,
            commands::instances::list_workspace_profiles,
            commands::instances::create_workspace_profile,
            commands::instances::delete_workspace_profile,
            commands::instances::minimize_instance,
            commands::instances::restore_instance,
            commands::oauth::get_oauth_config_status,
            commands::oauth::start_roblox_oauth_link,
            commands::oauth::refresh_account_oauth,
            commands::oauth::revoke_account_oauth,
            commands::tools::list_account_extended_meta,
            commands::tools::update_account_extended_meta,
            commands::tools::list_group_extended_meta,
            commands::tools::update_group_extended,
            commands::tools::delete_group_with_reassignment,
            commands::tools::list_presets,
            commands::tools::create_preset,
            commands::tools::update_preset,
            commands::tools::delete_preset,
            commands::tools::list_stored_notifications,
            commands::tools::mark_notification_read,
            commands::tools::mark_all_notifications_read,
            commands::tools::delete_stored_notification,
            commands::tools::clear_stored_notifications,
            commands::tools::list_backups,
            commands::tools::validate_database_backup,
            commands::tools::run_system_diagnostics,
            commands::tools::check_for_updates,
            commands::instances::confirm_app_close,
        ])
        .run(tauri::generate_context!());
    if let Err(err) = result {
        eprintln!("Error crítico al ejecutar Doble X Manager: {err}");
    }
}
