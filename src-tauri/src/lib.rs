pub mod commands;
pub mod database;
pub mod errors;
pub mod events;
pub mod modules;

use std::sync::Arc;

use chrono::Utc;
use tauri::Manager;

use database::Database;
use modules::credentials::CredentialVault;
use modules::launcher::InstanceManager;
use modules::logging::init_logging;
use modules::process_monitor::ProcessMonitor;
use modules::roblox_api::RobloxApiClient;

pub struct AppState {
    pub db: Arc<Database>,
    pub vault: Arc<CredentialVault>,
    pub roblox_api: Arc<RobloxApiClient>,
    pub process_monitor: Arc<ProcessMonitor>,
    pub instance_manager: Arc<InstanceManager>,
    pub started_at: String,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();
    tracing::info!("Iniciando Doble X Manager v{}", env!("CARGO_PKG_VERSION"));

    tauri::Builder::default()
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

            let instance_manager = InstanceManager::new();

            let _ = db.record_activity(
                "info",
                "system",
                &format!(
                    "Doble X Manager v{} iniciado (guard multi-instancia: {}).",
                    env!("CARGO_PKG_VERSION"),
                    instance_manager.guard_state()
                ),
            );

            let state = AppState {
                db: Arc::new(db),
                vault: Arc::new(vault),
                roblox_api: Arc::new(roblox_api),
                process_monitor: Arc::new(ProcessMonitor::new()),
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
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.instance_manager.is_force_close() {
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
                    let active = state
                        .instance_manager
                        .active_supervised_count(&state.process_monitor);
                    if active > 0 {
                        api.prevent_close();
                        events::emit_close_confirmation_required(window.app_handle(), active);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::get_system_info,
            commands::system::scan_roblox_processes,
            commands::dashboard::get_dashboard_summary,
            commands::logs::get_activity_logs,
            commands::logs::clear_activity_logs,
            commands::settings::get_app_preferences,
            commands::settings::update_app_preference,
            commands::accounts::list_account_groups,
            commands::accounts::create_account_group,
            commands::accounts::update_account_group,
            commands::accounts::delete_account_group,
            commands::accounts::list_accounts,
            commands::accounts::add_account_by_cookie,
            commands::accounts::open_roblox_login_window,
            commands::accounts::verify_account_session,
            commands::accounts::update_account,
            commands::accounts::delete_account,
            commands::accounts::get_accounts_presence,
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
            commands::instances::get_multi_instance_status,
            commands::instances::list_supervised_instances,
            commands::instances::launch_roblox_instances,
            commands::instances::focus_instance,
            commands::instances::relaunch_instance,
            commands::instances::close_instance,
            commands::instances::close_all_instances,
            commands::instances::get_monitors,
            commands::instances::apply_instances_grid_layout,
            commands::instances::confirm_app_close,
        ])
        .run(tauri::generate_context!())
        .expect("Error crítico al ejecutar Doble X Manager");
}
