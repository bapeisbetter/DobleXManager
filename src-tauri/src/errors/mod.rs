use serde::Serialize;
use thiserror::Error;

/// Structured error type returned by Tauri commands to the frontend.
/// Guarantees no panics or raw sensitive internals leak over IPC.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("Error de validación: {0}")]
    Validation(String),

    #[error("Recurso no encontrado: {0}")]
    NotFound(String),

    #[error("Error de base de datos: {0}")]
    Database(String),

    #[error("Error del monitor de procesos: {0}")]
    ProcessMonitor(String),

    #[error("Error de credenciales: {0}")]
    Credential(String),

    #[error("Error de autenticación con Roblox: {0}")]
    Auth(String),

    #[error("Error de red con Roblox API: {0}")]
    Network(String),

    #[error("Error de API pública de Roblox: {0}")]
    RobloxApi(String),

    #[error("Error del lanzador de instancias: {0}")]
    Launcher(String),

    #[error("Error Win32: {0}")]
    Win32(String),

    #[error("Error de sincronización interna: {0}")]
    StateLock(String),

    #[error("Error de entrada/salida: {0}")]
    Io(String),

    #[error("Error interno: {0}")]
    Internal(String),
}

#[derive(Debug, Serialize)]
struct SerializedError<'a> {
    code: &'a str,
    message: String,
}

impl AppError {
    pub fn code(&self) -> &'static str {
        match self {
            AppError::Validation(_) => "VALIDATION_ERROR",
            AppError::NotFound(_) => "NOT_FOUND",
            AppError::Database(_) => "DATABASE_ERROR",
            AppError::ProcessMonitor(_) => "PROCESS_MONITOR_ERROR",
            AppError::Credential(_) => "CREDENTIAL_ERROR",
            AppError::Auth(_) => "AUTH_ERROR",
            AppError::Network(_) => "NETWORK_ERROR",
            AppError::RobloxApi(_) => "ROBLOX_API_ERROR",
            AppError::Launcher(_) => "LAUNCHER_ERROR",
            AppError::Win32(_) => "WIN32_ERROR",
            AppError::StateLock(_) => "STATE_LOCK_ERROR",
            AppError::Io(_) => "IO_ERROR",
            AppError::Internal(_) => "INTERNAL_ERROR",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        let payload = SerializedError {
            code: self.code(),
            message: self.to_string(),
        };
        payload.serialize(serializer)
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(err: rusqlite::Error) -> Self {
        AppError::Database(err.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        AppError::Io(err.to_string())
    }
}
