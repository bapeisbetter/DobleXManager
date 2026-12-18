pub mod migrations;
pub mod repository;

use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;

use crate::errors::AppError;
pub use repository::{ActivityLogEntry, AppPreference, EntityCounts};

pub struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    pub fn open(path: PathBuf) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let mut conn = Connection::open(&path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;

        migrations::run_migrations(&mut conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
            path,
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, AppError> {
        let mut conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        migrations::run_migrations(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
            path: PathBuf::from(":memory:"),
        })
    }

    pub fn path_display(&self) -> String {
        self.path.to_string_lossy().to_string()
    }

    pub fn health_check(&self) -> Result<bool, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::health_check(&conn)
    }

    pub fn get_entity_counts(&self) -> Result<EntityCounts, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::query_entity_counts(&conn)
    }

    pub fn record_activity(
        &self,
        level: &str,
        category: &str,
        message: &str,
    ) -> Result<ActivityLogEntry, AppError> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::insert_activity_log(&mut conn, level, category, message)
    }

    pub fn list_activity_logs(
        &self,
        level: Option<&str>,
        limit: usize,
    ) -> Result<Vec<ActivityLogEntry>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::query_activity_logs(&conn, level, limit)
    }

    pub fn clear_activity_logs(&self) -> Result<usize, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::delete_all_activity_logs(&conn)
    }

    pub fn get_preferences(&self) -> Result<Vec<AppPreference>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::query_preferences(&conn)
    }

    pub fn get_preference_value(&self, key: &str) -> Result<Option<String>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::query_preference_value(&conn, key)
    }

    pub fn set_preference(&self, key: &str, value: &str) -> Result<AppPreference, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))?;
        repository::upsert_preference(&conn, key, value)
    }
}

#[cfg(test)]
mod tests {
    use super::Database;

    #[test]
    fn initializes_schema_and_default_preferences() {
        let db = Database::open_in_memory().expect("in-memory DB should initialize");
        assert!(db.health_check().expect("health check should succeed"));
        let counts = db.get_entity_counts().expect("counts query should succeed");
        assert_eq!(counts.accounts, 0);
        assert_eq!(counts.games, 0);
        assert_eq!(counts.private_servers, 0);

        let prefs = db.get_preferences().expect("preferences query should succeed");
        assert_eq!(prefs.len(), 4);
    }

    #[test]
    fn rejects_invalid_preference_keys_and_values() {
        let db = Database::open_in_memory().expect("in-memory DB should initialize");
        assert!(db.set_preference("unknown_key", "123").is_err());
        assert!(db.set_preference("process_poll_interval_ms", "100").is_err());
        assert!(db.set_preference("process_poll_interval_ms", "5000").is_ok());
    }

    #[test]
    fn records_and_sanitizes_activity_logs() {
        let db = Database::open_in_memory().expect("in-memory DB should initialize");
        let entry = db
            .record_activity("info", "system", "Aplicación iniciada")
            .expect("should record log");
        assert_eq!(entry.level, "info");

        let redacted = db
            .record_activity("warn", "security", "cookie=_ROBLOSECURITY=secret")
            .expect("should sanitize and record");
        assert_eq!(redacted.message, "[CONTENIDO SENSIBLE REDACTADO]");

        let logs = db.list_activity_logs(None, 10).expect("should list logs");
        assert_eq!(logs.len(), 2);
    }

    #[test]
    fn enforces_log_retention_limit_keeping_newest_entries() {
        let db = Database::open_in_memory().expect("in-memory DB should initialize");
        db.set_preference("log_retention_limit", "50")
            .expect("should set retention limit");

        for i in 1..=55 {
            db.record_activity("info", "test", &format!("Evento #{}", i))
                .expect("should insert log");
        }

        let logs = db.list_activity_logs(None, 100).expect("should list logs");
        assert_eq!(logs.len(), 50);
        assert_eq!(logs[0].message, "Evento #55");
        assert_eq!(logs[49].message, "Evento #6");
    }
}
