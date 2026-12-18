pub mod commands;
pub mod database;
pub mod errors;
pub mod events;
pub mod modules;

use std::sync::Arc;

use chrono::Utc;
use tauri::Manager;

use database::Database;
use modules::logging::init_logging;
use modules::process_monitor::ProcessMonitor;

pub struct AppState {
    pub db: Arc<Database>,
    pub process_monitor: Arc<ProcessMonitor>,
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
                    format!("No se pudo resolver el directorio de datos de la aplicación: {}", err),
                )
            })?;
            let db_path = data_dir.join("doble_x_manager.db");

            let db = Database::open(db_path).map_err(|err| {
                tracing::error!("No se pudo inicializar SQLite: {}", err);
                std::io::Error::new(std::io::ErrorKind::Other, err.to_string())
            })?;

            let _ = db.record_activity(
                "info",
                "system",
                "Doble X Manager iniciado correctamente (Fase 1).",
            );

            let state = AppState {
                db: Arc::new(db),
                process_monitor: Arc::new(ProcessMonitor::new()),
                started_at: Utc::now().to_rfc3339(),
            };

            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::get_system_info,
            commands::system::scan_roblox_processes,
            commands::dashboard::get_dashboard_summary,
            commands::logs::get_activity_logs,
            commands::logs::clear_activity_logs,
            commands::settings::get_app_preferences,
            commands::settings::update_app_preference,
        ])
        .run(tauri::generate_context!())
        .expect("Error crítico al ejecutar Doble X Manager");
}
