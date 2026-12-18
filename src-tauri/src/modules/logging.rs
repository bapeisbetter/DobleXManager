use tracing_subscriber::EnvFilter;

const MAX_LOG_CHARS: usize = 500;
const TRUNCATED_PREFIX_CHARS: usize = 497;

/// Initializes structured logging via `tracing_subscriber`.
/// Safe to call once during startup.
pub fn init_logging() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("doble_x_manager_lib=info,warn"));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .with_thread_ids(false)
        .compact()
        .try_init();
}

/// Detects sensitive key-value or JSON pairs such as `password=...`, `"password": ...`,
/// `token: ...`, `"cookie": ...`, or `secret=...`.
fn contains_sensitive_key_value(lower: &str) -> bool {
    const SENSITIVE_KEYS: &[&str] = &["password", "passwd", "token", "cookie", "secret"];

    for key in SENSITIVE_KEYS {
        let mut search_start = 0;
        while let Some(rel_idx) = lower[search_start..].find(key) {
            let idx = search_start + rel_idx;
            let after_key = &lower[idx + key.len()..];
            let trimmed = after_key.trim_start_matches(|c: char| {
                c.is_ascii_whitespace() || c == '"' || c == '\''
            });
            if trimmed.starts_with(':') || trimmed.starts_with('=') {
                return true;
            }
            search_start = idx + key.len();
        }
    }
    false
}

/// Redacts potentially sensitive credential tokens before persisting or logging text.
/// Truncates safely by Unicode scalar values (`chars()`) to prevent UTF-8 boundary panics.
pub fn sanitize_log_message(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    let sensitive_markers = [
        "_roblosecurity",
        "_|warning:-do-not-share-this",
        "authorization:",
        "bearer ",
    ];

    if sensitive_markers.iter().any(|marker| lower.contains(marker))
        || contains_sensitive_key_value(&lower)
    {
        return "[CONTENIDO SENSIBLE REDACTADO]".to_string();
    }

    let trimmed = raw.trim();
    if trimmed.chars().count() > MAX_LOG_CHARS {
        let prefix: String = trimmed.chars().take(TRUNCATED_PREFIX_CHARS).collect();
        format!("{}...", prefix)
    } else {
        trimmed.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::sanitize_log_message;

    #[test]
    fn redacts_roblox_cookie_and_warning_markers() {
        assert_eq!(
            sanitize_log_message("Intento con _ROBLOSECURITY=abc123"),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
        assert_eq!(
            sanitize_log_message("_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow"),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
        assert_eq!(
            sanitize_log_message("Authorization: Basic dXNlcjpwYXNz"),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
    }

    #[test]
    fn redacts_json_and_key_value_credentials() {
        assert_eq!(
            sanitize_log_message(r#"{"password": "mi_clave_secreta"}"#),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
        assert_eq!(
            sanitize_log_message(r#"{"token":"xyz987"}"#),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
        assert_eq!(
            sanitize_log_message("cookie: session=123"),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
        assert_eq!(
            sanitize_log_message("secret = topsecret"),
            "[CONTENIDO SENSIBLE REDACTADO]"
        );
    }

    #[test]
    fn preserves_normal_log_messages() {
        let msg = "  Escaneo de procesos completado: 0 instancias detectadas  ";
        assert_eq!(
            sanitize_log_message(msg),
            "Escaneo de procesos completado: 0 instancias detectadas"
        );
    }

    #[test]
    fn truncates_multibyte_utf8_without_panicking() {
        // 600 multibyte UTF-8 characters (1200 bytes > 500 bytes)
        let long_utf8: String = "á".repeat(600);
        let sanitized = sanitize_log_message(&long_utf8);
        assert!(sanitized.ends_with("..."));
        assert_eq!(sanitized.chars().count(), 500);
    }
}
