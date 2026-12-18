use serde::Serialize;
use thiserror::Error;

/// Structured error type returned by Tauri commands to the frontend.
/// Guarantees no panics or raw sensitive internals leak over IPC.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("Error de validación: {0}")]
    Validation(String),

    #[error("Error de base de datos: {0}")]
    Database(String),

    #[error("Error del monitor de procesos: {0}")]
    ProcessMonitor(String),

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
            AppError::Database(_) => "DATABASE_ERROR",
            AppError::ProcessMonitor(_) => "PROCESS_MONITOR_ERROR",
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
