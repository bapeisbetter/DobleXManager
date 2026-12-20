pub mod migrations;
pub mod repository;

use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;

use crate::errors::AppError;
pub use repository::{
    AccountGroup, AccountRecord, ActivityLogEntry, AppPreference, EntityCounts, GameRecord,
    PrivateServerRecord, AccountExtendedMeta, BackupRecord, GroupExtendedMeta, PresetRecord, StoredNotification, WorkspaceProfile,
};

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

    fn lock_conn(&self) -> Result<std::sync::MutexGuard<'_, Connection>, AppError> {
        self.conn
            .lock()
            .map_err(|_| AppError::StateLock("No se pudo bloquear conexión SQLite".into()))
    }

    pub fn health_check(&self) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::health_check(&conn)
    }

    pub fn get_entity_counts(&self) -> Result<EntityCounts, AppError> {
        let conn = self.lock_conn()?;
        repository::query_entity_counts(&conn)
    }

    pub fn record_activity(
        &self,
        level: &str,
        category: &str,
        message: &str,
    ) -> Result<ActivityLogEntry, AppError> {
        let mut conn = self.lock_conn()?;
        repository::insert_activity_log(&mut conn, level, category, message)
    }

    pub fn list_activity_logs(
        &self,
        level: Option<&str>,
        limit: usize,
    ) -> Result<Vec<ActivityLogEntry>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_activity_logs(&conn, level, limit)
    }

    pub fn clear_activity_logs(&self) -> Result<usize, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_all_activity_logs(&conn)
    }

    pub fn get_preferences(&self) -> Result<Vec<AppPreference>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_preferences(&conn)
    }

    pub fn get_preference_value(&self, key: &str) -> Result<Option<String>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_preference_value(&conn, key)
    }

    pub fn set_preference(&self, key: &str, value: &str) -> Result<AppPreference, AppError> {
        let conn = self.lock_conn()?;
        repository::upsert_preference(&conn, key, value)
    }

    pub fn reset_default_preferences(&self) -> Result<Vec<AppPreference>, AppError> {
        let mut conn = self.lock_conn()?;
        repository::reset_default_preferences(&mut conn)
    }

    pub fn create_backup(&self, backup_path: &std::path::Path) -> Result<String, AppError> {
        let conn = self.lock_conn()?;
        repository::create_consistent_backup(&conn, backup_path)
    }

    // Workspace Profiles
    pub fn list_workspace_profiles(&self) -> Result<Vec<WorkspaceProfile>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_workspace_profiles(&conn)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_workspace_profile(
        &self,
        name: &str,
        description: Option<&str>,
        expected_windows: i64,
        layout_mode: &str,
        cols: Option<i64>,
        rows: Option<i64>,
        monitor_index: Option<i64>,
        span_all_monitors: bool,
        gap: i64,
        margin: i64,
    ) -> Result<WorkspaceProfile, AppError> {
        let conn = self.lock_conn()?;
        repository::insert_workspace_profile(
            &conn,
            name,
            description,
            expected_windows,
            layout_mode,
            cols,
            rows,
            monitor_index,
            span_all_monitors,
            gap,
            margin,
        )
    }

    pub fn delete_workspace_profile(&self, id: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_workspace_profile(&conn, id)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_account_profile(
        &self,
        username: &str,
        display_name: Option<&str>,
        roblox_user_id: Option<i64>,
        avatar_url: Option<&str>,
        group_id: Option<&str>,
        status: Option<&str>,
        notes: Option<&str>,
    ) -> Result<AccountRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::insert_account_profile(
            &conn,
            username,
            display_name,
            roblox_user_id,
            avatar_url,
            group_id,
            status,
            notes,
        )
    }

    // Account Groups
    pub fn list_account_groups(&self) -> Result<Vec<AccountGroup>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_account_groups(&conn)
    }

    pub fn create_account_group(&self, name: &str, color_hex: &str) -> Result<AccountGroup, AppError> {
        let conn = self.lock_conn()?;
        repository::insert_account_group(&conn, name, color_hex)
    }

    pub fn update_account_group(
        &self,
        id: &str,
        name: &str,
        color_hex: &str,
    ) -> Result<AccountGroup, AppError> {
        let conn = self.lock_conn()?;
        repository::update_account_group(&conn, id, name, color_hex)
    }

    pub fn delete_account_group(&self, id: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_account_group(&conn, id)
    }

    // Accounts
    pub fn list_accounts(&self) -> Result<Vec<AccountRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_accounts(&conn)
    }

    pub fn get_account_by_id(&self, id: &str) -> Result<Option<AccountRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_account_by_id(&conn, id)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn upsert_authenticated_account(
        &self,
        roblox_user_id: i64,
        username: &str,
        display_name: Option<&str>,
        avatar_url: Option<&str>,
        group_id: Option<&str>,
        notes: Option<&str>,
        credential_ref: &str,
    ) -> Result<AccountRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::upsert_authenticated_account(
            &conn,
            roblox_user_id,
            username,
            display_name,
            avatar_url,
            group_id,
            notes,
            credential_ref,
        )
    }

    pub fn update_account_metadata(
        &self,
        id: &str,
        group_id: Option<&str>,
        notes: Option<&str>,
    ) -> Result<AccountRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::update_account_metadata(&conn, id, group_id, notes)
    }

    pub fn update_account(
        &self,
        id: &str,
        display_name: Option<&str>,
        group_id: Option<&str>,
        status: Option<&str>,
        notes: Option<&str>,
    ) -> Result<AccountRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::update_account(&conn, id, display_name, group_id, status, notes)
    }

    pub fn update_account_verification(
        &self,
        id: &str,
        status: &str,
        username: Option<&str>,
        display_name: Option<&str>,
        avatar_url: Option<&str>,
    ) -> Result<AccountRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::update_account_verification(&conn, id, status, username, display_name, avatar_url)
    }

    pub fn touch_account_last_used(&self, id: &str) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        repository::touch_account_last_used(&conn, id)
    }

    pub fn delete_account(&self, id: &str) -> Result<Option<String>, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_account(&conn, id)
    }

    // Games
    pub fn list_games(&self) -> Result<Vec<GameRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_games(&conn)
    }

    pub fn get_game_by_id(&self, id: &str) -> Result<Option<GameRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_game_by_id(&conn, id)
    }

    pub fn create_game(
        &self,
        place_id: i64,
        universe_id: Option<i64>,
        name: &str,
        is_favorite: bool,
        thumbnail_url: Option<&str>,
    ) -> Result<GameRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::insert_game(&conn, place_id, universe_id, name, is_favorite, thumbnail_url)
    }

    pub fn update_game(
        &self,
        id: &str,
        name: &str,
        is_favorite: bool,
    ) -> Result<GameRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::update_game(&conn, id, name, is_favorite)
    }

    pub fn toggle_game_favorite(&self, id: &str) -> Result<GameRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::toggle_game_favorite(&conn, id)
    }

    pub fn touch_game_last_played_by_place_id(&self, place_id: i64) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        repository::touch_game_last_played_by_place_id(&conn, place_id)
    }

    pub fn delete_game(&self, id: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_game(&conn, id)
    }

    // Private Servers
    pub fn list_private_servers(
        &self,
        game_id: Option<&str>,
    ) -> Result<Vec<PrivateServerRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_private_servers(&conn, game_id)
    }

    pub fn get_private_server_by_id(
        &self,
        id: &str,
    ) -> Result<Option<PrivateServerRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::query_private_server_by_id(&conn, id)
    }

    pub fn create_private_server(
        &self,
        game_id: &str,
        name: &str,
        access_code_ref: &str,
        notes: Option<&str>,
    ) -> Result<PrivateServerRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::insert_private_server(&conn, game_id, name, access_code_ref, notes)
    }

    pub fn update_private_server(
        &self,
        id: &str,
        name: &str,
        access_code_ref: &str,
        notes: Option<&str>,
    ) -> Result<PrivateServerRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::update_private_server(&conn, id, name, access_code_ref, notes)
    }

    pub fn delete_private_server(&self, id: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_private_server(&conn, id)
    }

    pub fn list_account_extended_meta(&self) -> Result<Vec<AccountExtendedMeta>, AppError> {
        let conn = self.lock_conn()?;
        repository::list_account_extended_meta(&conn)
    }

    pub fn update_account_extended_meta(
        &self,
        account_id: &str,
        tags: Option<&[String]>,
        is_favorite: Option<bool>,
        profile_url: Option<&str>,
    ) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        repository::update_account_extended_meta(&conn, account_id, tags, is_favorite, profile_url)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_account_oauth_state(
        &self,
        account_id: &str,
        oauth_state: &str,
        credential_ref: Option<&str>,
        oauth_scopes: Option<&str>,
        oauth_expires_at: Option<&str>,
        oauth_subject: Option<&str>,
        profile_url: Option<&str>,
        avatar_url: Option<&str>,
        account_created_at: Option<&str>,
        oauth_last_error: Option<&str>,
    ) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        repository::update_account_oauth_state(
            &conn,
            account_id,
            oauth_state,
            credential_ref,
            oauth_scopes,
            oauth_expires_at,
            oauth_subject,
            profile_url,
            avatar_url,
            account_created_at,
            oauth_last_error,
        )
    }

    pub fn list_group_extended_meta(&self) -> Result<Vec<GroupExtendedMeta>, AppError> {
        let conn = self.lock_conn()?;
        repository::list_group_extended_meta(&conn)
    }

    pub fn update_group_extended(
        &self,
        id: &str,
        name: &str,
        color_hex: &str,
        description: Option<&str>,
        icon: Option<&str>,
        sort_order: Option<i64>,
    ) -> Result<AccountGroup, AppError> {
        let conn = self.lock_conn()?;
        repository::update_group_extended(&conn, id, name, color_hex, description, icon, sort_order)
    }

    pub fn delete_group_with_reassignment(
        &self,
        id: &str,
        reassign_to_group_id: Option<&str>,
    ) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_group_with_reassignment(&conn, id, reassign_to_group_id)
    }

    pub fn list_presets(&self) -> Result<Vec<PresetRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::list_presets(&conn)
    }

    pub fn create_preset(
        &self,
        name: &str,
        description: Option<&str>,
        payload_json: &str,
    ) -> Result<PresetRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::create_preset(&conn, name, description, payload_json)
    }

    pub fn update_preset(
        &self,
        id: &str,
        name: &str,
        description: Option<&str>,
        payload_json: &str,
    ) -> Result<PresetRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::update_preset(&conn, id, name, description, payload_json)
    }

    pub fn delete_preset(&self, id: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_preset(&conn, id)
    }

    pub fn list_notifications(&self, limit: usize) -> Result<Vec<StoredNotification>, AppError> {
        let conn = self.lock_conn()?;
        repository::list_notifications(&conn, limit)
    }

    pub fn record_notification(
        &self,
        category: &str,
        level: &str,
        title: &str,
        message: &str,
    ) -> Result<StoredNotification, AppError> {
        let conn = self.lock_conn()?;
        repository::record_notification(&conn, category, level, title, message)
    }

    pub fn mark_notification_read(&self, id: &str, is_read: bool) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::mark_notification_read(&conn, id, is_read)
    }

    pub fn mark_all_notifications_read(&self) -> Result<usize, AppError> {
        let conn = self.lock_conn()?;
        repository::mark_all_notifications_read(&conn)
    }

    pub fn delete_notification(&self, id: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        repository::delete_notification(&conn, id)
    }

    pub fn clear_notifications(&self) -> Result<usize, AppError> {
        let conn = self.lock_conn()?;
        repository::clear_notifications(&conn)
    }

    pub fn list_backups(&self) -> Result<Vec<BackupRecord>, AppError> {
        let conn = self.lock_conn()?;
        repository::list_backups(&conn)
    }

    pub fn record_backup(
        &self,
        file_path: &str,
        size_bytes: i64,
        status: &str,
        schema_version: i32,
    ) -> Result<BackupRecord, AppError> {
        let conn = self.lock_conn()?;
        repository::record_backup(&conn, file_path, size_bytes, status, schema_version)
    }

    pub fn check_integrity(&self) -> Result<String, AppError> {
        let conn = self.lock_conn()?;
        repository::check_integrity(&conn)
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
        assert_eq!(prefs.len(), super::migrations::DEFAULT_PREFERENCES.len());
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

    #[test]
    fn crud_groups_accounts_games_and_private_servers() {
        let db = Database::open_in_memory().expect("db init");
        let group = db
            .create_account_group("Farm", "#8B35E8")
            .expect("create group");
        assert_eq!(group.name, "Farm");

        let acc = db
            .upsert_authenticated_account(
                12345,
                "PlayerOne",
                Some("Player One"),
                Some("https://tr.rbxcdn.com/avatar.png"),
                Some(&group.id),
                Some("Main alt"),
                "cred_12345",
            )
            .expect("upsert account");
        assert_eq!(acc.username, "PlayerOne");
        assert!(acc.has_credential);
        assert_eq!(acc.status, "verified");

        let game = db
            .create_game(4924922222, Some(1686885941), "Brookhaven RP", true, None)
            .expect("create game");
        assert!(game.is_favorite);

        let ps = db
            .create_private_server(&game.id, "VIP 1", "1234567890", Some("Private farm"))
            .expect("create private server");
        assert_eq!(ps.place_id, Some(4924922222));

        let counts = db.get_entity_counts().expect("counts");
        assert_eq!(counts.groups, 1);
        assert_eq!(counts.accounts, 1);
        assert_eq!(counts.games, 1);
        assert_eq!(counts.private_servers, 1);

        // Deleting game cascades private servers
        assert!(db.delete_game(&game.id).expect("delete game"));
        assert_eq!(db.list_private_servers(None).expect("list ps").len(), 0);

        // Deleting group sets account.group_id to NULL
        assert!(db.delete_account_group(&group.id).expect("delete group"));
        let reloaded = db
            .get_account_by_id(&acc.id)
            .expect("get acc")
            .expect("exists");
        assert!(reloaded.group_id.is_none());

        // Deleting account returns credential_ref for vault cleanup
        let removed_ref = db.delete_account(&acc.id).expect("delete account");
        assert_eq!(removed_ref.as_deref(), Some("cred_12345"));
    }
}
