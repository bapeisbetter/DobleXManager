use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{DateTime, Utc};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;
use uuid::Uuid;

use crate::errors::AppError;
use crate::modules::credentials::CredentialVault;

pub const ROBLOX_OAUTH_AUTHORIZE_URL: &str = "https://apis.roblox.com/oauth/v1/authorize";
pub const ROBLOX_OAUTH_TOKEN_URL: &str = "https://apis.roblox.com/oauth/v1/token";
pub const ROBLOX_OAUTH_REVOKE_URL: &str = "https://apis.roblox.com/oauth/v1/token/revoke";
pub const ROBLOX_OAUTH_USERINFO_URL: &str = "https://apis.roblox.com/oauth/v1/userinfo";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthConfigStatus {
    pub configured: bool,
    pub client_id_preview: Option<String>,
    pub redirect_uri: String,
    pub scopes: String,
    pub dpapi_available: bool,
    pub missing_requirements: Vec<String>,
    pub notice: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthUserInfo {
    pub sub: String,
    pub name: Option<String>,
    pub nickname: Option<String>,
    pub preferred_username: Option<String>,
    pub created_at: Option<i64>,
    pub profile: Option<String>,
    pub picture: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthLinkResult {
    pub account_id: String,
    pub oauth_state: String,
    pub subject: Option<String>,
    pub username: Option<String>,
    pub display_name: Option<String>,
    pub profile_url: Option<String>,
    pub avatar_url: Option<String>,
    pub account_created_at: Option<String>,
    pub scopes: Option<String>,
    pub expires_at: Option<String>,
    pub message: String,
}

/// Stored exclusively inside Windows DPAPI (`CredentialVault`), NEVER in SQLite or logs.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredOAuthTokens {
    access_token: String,
    refresh_token: Option<String>,
    expires_at: String,
    scope: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TokenEndpointResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<i64>,
    scope: Option<String>,
}

#[derive(Debug, Clone)]
pub struct PkcePair {
    pub code_verifier: String,
    pub code_challenge: String,
    pub state: String,
    pub nonce: String,
}

/// Generates a RFC 7636 PKCE pair (`S256`) plus CSRF `state` and OIDC `nonce`.
pub fn generate_pkce_pair() -> PkcePair {
    let mut entropy = [0u8; 32];
    let u1 = Uuid::new_v4();
    let u2 = Uuid::new_v4();
    entropy[..16].copy_from_slice(u1.as_bytes());
    entropy[16..].copy_from_slice(u2.as_bytes());

    let code_verifier = URL_SAFE_NO_PAD.encode(entropy);
    let code_challenge = compute_s256_challenge(&code_verifier);
    let state = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let nonce = format!("{}", Uuid::new_v4().simple());

    PkcePair {
        code_verifier,
        code_challenge,
        state,
        nonce,
    }
}

pub fn compute_s256_challenge(code_verifier: &str) -> String {
    let digest = Sha256::digest(code_verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

pub fn build_authorize_url(
    client_id: &str,
    redirect_uri: &str,
    scopes: &str,
    pkce: &PkcePair,
) -> Result<String, AppError> {
    let mut url = Url::parse(ROBLOX_OAUTH_AUTHORIZE_URL)
        .map_err(|e| AppError::Auth(format!("URL de autorización inválida: {}", e)))?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id.trim())
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("scope", scopes.trim())
        .append_pair("response_type", "code")
        .append_pair("code_challenge", &pkce.code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &pkce.state)
        .append_pair("nonce", &pkce.nonce);
    Ok(url.to_string())
}

pub fn validate_callback_query(
    raw_query: &str,
    expected_state: &str,
) -> Result<String, AppError> {
    let dummy = format!("http://127.0.0.1/oauth/callback?{}", raw_query);
    let parsed = Url::parse(&dummy)
        .map_err(|e| AppError::Auth(format!("Callback OAuth mal formado: {}", e)))?;

    let mut code: Option<String> = None;
    let mut state: Option<String> = None;
    let mut error: Option<String> = None;
    let mut error_description: Option<String> = None;

    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "code" => code = Some(v.into_owned()),
            "state" => state = Some(v.into_owned()),
            "error" => error = Some(v.into_owned()),
            "error_description" => error_description = Some(v.into_owned()),
            _ => {}
        }
    }

    if let Some(err_code) = error {
        let desc = error_description.unwrap_or_else(|| "Autorización rechazada por Roblox o el usuario.".into());
        return Err(AppError::Auth(format!("OAuth error ({}): {}", err_code, desc)));
    }

    let returned_state = state
        .ok_or_else(|| AppError::Auth("Callback OAuth sin parámetro state.".into()))?;
    if returned_state != expected_state {
        return Err(AppError::Auth(
            "Validación CSRF fallida: el parámetro state no coincide.".into(),
        ));
    }

    let auth_code = code
        .filter(|c| !c.trim().is_empty())
        .ok_or_else(|| AppError::Auth("Callback OAuth sin código de autorización.".into()))?;

    Ok(auth_code)
}

pub fn is_token_expired(expires_at_rfc3339: &str) -> bool {
    match DateTime::parse_from_rfc3339(expires_at_rfc3339) {
        Ok(dt) => dt.with_timezone(&Utc) <= Utc::now(),
        Err(_) => true,
    }
}

pub struct OAuthService {
    http: Client,
}

impl OAuthService {
    pub fn new() -> Result<Self, AppError> {
        let http = Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent("DobleXManager/0.4.0 (Official OAuth2 PKCE Client)")
            .build()
            .map_err(|e| AppError::Network(format!("No se pudo inicializar cliente OAuth: {}", e)))?;
        Ok(Self { http })
    }

    pub fn config_status(
        &self,
        client_id: Option<&str>,
        redirect_port: u16,
        scopes: &str,
        vault: &CredentialVault,
    ) -> OAuthConfigStatus {
        let env_client = std::env::var("DOBLEX_ROBLOX_CLIENT_ID").ok();
        let resolved_id = client_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .or_else(|| env_client.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()));

        let redirect_uri = format!("http://127.0.0.1:{}/oauth/callback", redirect_port);
        let vault_status = vault.security_status();
        let mut missing = Vec::new();
        if resolved_id.is_none() {
            missing.push("Registrar una aplicación OAuth 2.0 en Roblox Creator Hub y configurar el Client ID en Settings → Accounts (o variable DOBLEX_ROBLOX_CLIENT_ID).".into());
        }
        if !vault_status.dpapi_available {
            missing.push("Windows DPAPI es requerido para proteger tokens OAuth localmente.".into());
        }

        let preview = resolved_id.as_ref().map(|id| {
            if id.len() > 8 {
                format!("{}…{}", &id[..4], &id[id.len() - 4..])
            } else {
                "Configurado".into()
            }
        });

        let configured = resolved_id.is_some() && vault_status.dpapi_available;
        OAuthConfigStatus {
            configured,
            client_id_preview: preview,
            redirect_uri,
            scopes: if scopes.trim().is_empty() {
                "openid profile".into()
            } else {
                scopes.trim().into()
            },
            dpapi_available: vault_status.dpapi_available,
            missing_requirements: missing,
            notice: "OAuth 2.0 autoriza a DobleXManager a consultar identidad y recursos oficiales permitidos. No inicia sesión ni cambia la cuenta activa dentro de Roblox Player.".into(),
        }
    }

    /// Executes full Authorization Code + PKCE (`S256`) flow via system browser and localhost loopback callback.
    pub async fn authorize_account(
        &self,
        account_id: &str,
        client_id: &str,
        redirect_port: u16,
        scopes: &str,
        vault: &CredentialVault,
    ) -> Result<(OAuthLinkResult, String), AppError> {
        let clean_client = client_id.trim();
        if clean_client.is_empty() {
            return Err(AppError::Auth(
                "OAuth 2.0 no está configurado: falta el Client ID de tu aplicación registrada en Roblox Creator Hub.".into(),
            ));
        }

        let redirect_uri = format!("http://127.0.0.1:{}/oauth/callback", redirect_port);
        let pkce = generate_pkce_pair();
        let auth_url = build_authorize_url(clean_client, &redirect_uri, scopes, &pkce)?;

        let bind_addr = format!("127.0.0.1:{}", redirect_port);
        let listener = TcpListener::bind(&bind_addr).await.map_err(|e| {
            AppError::Auth(format!(
                "No se pudo abrir el puerto local {} para el callback OAuth: {}",
                redirect_port, e
            ))
        })?;

        open_system_browser(&auth_url)?;

        let auth_code = await_oauth_callback(listener, &pkce.state, Duration::from_secs(180)).await?;

        let token_resp = self
            .exchange_code_for_tokens(clean_client, &redirect_uri, &auth_code, &pkce.code_verifier)
            .await?;

        let userinfo = self.fetch_userinfo(&token_resp.access_token).await?;

        let expires_in = token_resp.expires_in.unwrap_or(899).max(60);
        let expires_at = (Utc::now() + chrono::Duration::seconds(expires_in)).to_rfc3339();
        let cred_ref = format!("oauth_{}", account_id);

        let token_payload = StoredOAuthTokens {
            access_token: token_resp.access_token,
            refresh_token: token_resp.refresh_token,
            expires_at: expires_at.clone(),
            scope: token_resp.scope.clone(),
        };
        let serialized = serde_json::to_string(&token_payload)
            .map_err(|e| AppError::Credential(format!("Error al serializar token OAuth: {}", e)))?;
        vault.store_secret(&cred_ref, &serialized)?;

        let created_at_iso = userinfo.created_at.and_then(|ts| {
            DateTime::from_timestamp(ts, 0).map(|dt| dt.to_rfc3339())
        });

        let result = OAuthLinkResult {
            account_id: account_id.to_string(),
            oauth_state: "authorized".into(),
            subject: Some(userinfo.sub),
            username: userinfo.preferred_username,
            display_name: userinfo.name.or(userinfo.nickname),
            profile_url: userinfo.profile,
            avatar_url: userinfo.picture,
            account_created_at: created_at_iso,
            scopes: token_resp.scope.or_else(|| Some(scopes.to_string())),
            expires_at: Some(expires_at),
            message: "Cuenta vinculada correctamente mediante Roblox OAuth 2.0 (PKCE).".into(),
        };

        Ok((result, cred_ref))
    }

    pub async fn refresh_account_token(
        &self,
        account_id: &str,
        cred_ref: &str,
        client_id: &str,
        vault: &CredentialVault,
    ) -> Result<OAuthLinkResult, AppError> {
        let raw = vault.load_secret(cred_ref).map_err(|_| {
            AppError::Auth("No existe un token OAuth almacenado en la bóveda DPAPI.".into())
        })?;
        let stored: StoredOAuthTokens = serde_json::from_str(&raw)
            .map_err(|e| AppError::Credential(format!("Token almacenado inválido: {}", e)))?;
        let refresh_tok = stored.refresh_token.ok_or_else(|| {
            AppError::Auth("No hay refresh_token disponible; vuelve a vincular la cuenta.".into())
        })?;

        let params = [
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_tok.as_str()),
            ("client_id", client_id.trim()),
        ];

        let resp = self
            .http
            .post(ROBLOX_OAUTH_TOKEN_URL)
            .form(&params)
            .send()
            .await
            .map_err(|e| AppError::Network(format!("Error al renovar token OAuth: {}", e)))?;

        if !resp.status().is_success() {
            return Err(AppError::Auth(format!(
                "La renovación OAuth falló (HTTP {}). Es posible que el token haya expirado o sido revocado.",
                resp.status().as_u16()
            )));
        }

        let token_resp: TokenEndpointResponse = resp
            .json()
            .await
            .map_err(|e| AppError::Auth(format!("Respuesta de renovación inválida: {}", e)))?;

        let expires_in = token_resp.expires_in.unwrap_or(899).max(60);
        let expires_at = (Utc::now() + chrono::Duration::seconds(expires_in)).to_rfc3339();

        let next_payload = StoredOAuthTokens {
            access_token: token_resp.access_token.clone(),
            refresh_token: token_resp.refresh_token.or(Some(refresh_tok)),
            expires_at: expires_at.clone(),
            scope: token_resp.scope.clone().or(stored.scope),
        };
        let serialized = serde_json::to_string(&next_payload)
            .map_err(|e| AppError::Credential(format!("Error al guardar token renovado: {}", e)))?;
        vault.store_secret(cred_ref, &serialized)?;

        let userinfo = self.fetch_userinfo(&token_resp.access_token).await.ok();
        let created_at_iso = userinfo
            .as_ref()
            .and_then(|u| u.created_at)
            .and_then(|ts| DateTime::from_timestamp(ts, 0).map(|dt| dt.to_rfc3339()));

        Ok(OAuthLinkResult {
            account_id: account_id.to_string(),
            oauth_state: "authorized".into(),
            subject: userinfo.as_ref().map(|u| u.sub.clone()),
            username: userinfo.as_ref().and_then(|u| u.preferred_username.clone()),
            display_name: userinfo
                .as_ref()
                .and_then(|u| u.name.clone().or_else(|| u.nickname.clone())),
            profile_url: userinfo.as_ref().and_then(|u| u.profile.clone()),
            avatar_url: userinfo.as_ref().and_then(|u| u.picture.clone()),
            account_created_at: created_at_iso,
            scopes: next_payload.scope,
            expires_at: Some(expires_at),
            message: "Token OAuth renovado y verificado correctamente.".into(),
        })
    }

    pub async fn revoke_and_disconnect(
        &self,
        cred_ref: Option<&str>,
        client_id: Option<&str>,
        vault: &CredentialVault,
    ) -> Result<bool, AppError> {
        let mut remote_revoked = false;
        if let Some(cref) = cred_ref {
            if let Ok(raw) = vault.load_secret(cref) {
                if let Ok(stored) = serde_json::from_str::<StoredOAuthTokens>(&raw) {
                    if let (Some(rtok), Some(cid)) = (stored.refresh_token, client_id) {
                        if !cid.trim().is_empty() {
                            let params = [("token", rtok.as_str()), ("client_id", cid.trim())];
                            if let Ok(resp) = self
                                .http
                                .post(ROBLOX_OAUTH_REVOKE_URL)
                                .form(&params)
                                .send()
                                .await
                            {
                                remote_revoked = resp.status().is_success();
                            }
                        }
                    }
                }
            }
            let _ = vault.delete_secret(cref);
        }
        Ok(remote_revoked)
    }

    async fn exchange_code_for_tokens(
        &self,
        client_id: &str,
        redirect_uri: &str,
        code: &str,
        code_verifier: &str,
    ) -> Result<TokenEndpointResponse, AppError> {
        let params = [
            ("grant_type", "authorization_code"),
            ("code", code),
            ("code_verifier", code_verifier),
            ("client_id", client_id),
            ("redirect_uri", redirect_uri),
        ];

        let resp = self
            .http
            .post(ROBLOX_OAUTH_TOKEN_URL)
            .form(&params)
            .send()
            .await
            .map_err(|e| AppError::Network(format!("Error al intercambiar código OAuth: {}", e)))?;

        if !resp.status().is_success() {
            return Err(AppError::Auth(format!(
                "Roblox rechazó el intercambio del código OAuth (HTTP {}). Verifica Client ID y Redirect URI.",
                resp.status().as_u16()
            )));
        }

        resp.json::<TokenEndpointResponse>()
            .await
            .map_err(|e| AppError::Auth(format!("Respuesta de token OAuth inválida: {}", e)))
    }

    async fn fetch_userinfo(&self, access_token: &str) -> Result<OAuthUserInfo, AppError> {
        let resp = self
            .http
            .get(ROBLOX_OAUTH_USERINFO_URL)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| AppError::Network(format!("Error al consultar /v1/userinfo: {}", e)))?;

        if !resp.status().is_success() {
            return Err(AppError::Auth(format!(
                "No se pudo obtener /v1/userinfo (HTTP {}).",
                resp.status().as_u16()
            )));
        }

        resp.json::<OAuthUserInfo>()
            .await
            .map_err(|e| AppError::Auth(format!("JSON inválido en /v1/userinfo: {}", e)))
    }
}

async fn await_oauth_callback(
    listener: TcpListener,
    expected_state: &str,
    timeout: Duration,
) -> Result<String, AppError> {
    let accept_fut = listener.accept();
    let (mut stream, _) = tokio::time::timeout(timeout, accept_fut)
        .await
        .map_err(|_| AppError::Auth("Tiempo de espera agotado esperando la autorización OAuth en el navegador.".into()))?
        .map_err(|e| AppError::Auth(format!("Error al aceptar callback OAuth: {}", e)))?;

    let mut buf = [0u8; 4096];
    let n = stream
        .read(&mut buf)
        .await
        .map_err(|e| AppError::Auth(format!("Error al leer callback OAuth: {}", e)))?;
    let req_str = String::from_utf8_lossy(&buf[..n]);
    let first_line = req_str.lines().next().unwrap_or("");
    let path_and_query = first_line.split_whitespace().nth(1).unwrap_or("");
    let query = path_and_query.split_once('?').map(|(_, q)| q).unwrap_or("");

    let result = validate_callback_query(query, expected_state);

    let (status_line, body) = match &result {
        Ok(_) => (
            "HTTP/1.1 200 OK",
            "<html><body style='font-family:sans-serif;background:#09090D;color:#E5E1F2;padding:32px'><h2>Autorización recibida</h2><p>Puedes cerrar esta pestaña y volver a Doble X Manager.</p></body></html>",
        ),
        Err(_) => (
            "HTTP/1.1 400 Bad Request",
            "<html><body style='font-family:sans-serif;background:#09090D;color:#F87171;padding:32px'><h2>Error de autorización</h2><p>Vuelve a Doble X Manager para revisar el detalle del error.</p></body></html>",
        ),
    };

    let http_resp = format!(
        "{}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status_line,
        body.len(),
        body
    );
    let _ = stream.write_all(http_resp.as_bytes()).await;
    let _ = stream.shutdown().await;

    result
}

#[cfg(target_os = "windows")]
fn open_system_browser(url: &str) -> Result<(), AppError> {
    use std::process::Command;
    Command::new("cmd")
        .args(["/C", "start", "", url])
        .spawn()
        .map_err(|e| AppError::Auth(format!("No se pudo abrir el navegador del sistema: {}", e)))?;
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn open_system_browser(_url: &str) -> Result<(), AppError> {
    Err(AppError::Auth(
        "La apertura automática del navegador para OAuth está habilitada en Windows.".into(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_s256_matches_rfc7636_vector() {
        // RFC 7636 Appendix B test vector
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let expected = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
        assert_eq!(compute_s256_challenge(verifier), expected);
    }

    #[test]
    fn pkce_pair_meets_length_and_uniqueness() {
        let p1 = generate_pkce_pair();
        let p2 = generate_pkce_pair();
        assert!(p1.code_verifier.len() >= 43 && p1.code_verifier.len() <= 128);
        assert_ne!(p1.code_verifier, p2.code_verifier);
        assert_ne!(p1.state, p2.state);
        assert_eq!(compute_s256_challenge(&p1.code_verifier), p1.code_challenge);
    }

    #[test]
    fn callback_validation_handles_success_mismatch_and_error() {
        assert_eq!(
            validate_callback_query("code=abc123&state=xyz", "xyz").unwrap(),
            "abc123"
        );
        assert!(validate_callback_query("code=abc123&state=wrong", "xyz").is_err());
        assert!(validate_callback_query("error=access_denied&state=xyz", "xyz").is_err());
        assert!(validate_callback_query("state=xyz", "xyz").is_err());
    }

    #[test]
    fn expiration_check_detects_past_and_future() {
        let past = (Utc::now() - chrono::Duration::minutes(5)).to_rfc3339();
        let future = (Utc::now() + chrono::Duration::minutes(10)).to_rfc3339();
        assert!(is_token_expired(&past));
        assert!(!is_token_expired(&future));
        assert!(is_token_expired("not-a-date"));
    }
}
