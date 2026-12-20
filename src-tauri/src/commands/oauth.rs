use tauri::{AppHandle, State};

use crate::errors::AppError;
use crate::events::emit_activity_logged;
use crate::modules::oauth::{OAuthConfigStatus, OAuthLinkResult};
use crate::AppState;

fn resolve_oauth_prefs(state: &AppState) -> (Option<String>, u16, String) {
    let client_id = state
        .db
        .get_preference_value("oauth_client_id")
        .ok()
        .flatten()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            std::env::var("DOBLEX_ROBLOX_CLIENT_ID")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        });

    let port: u16 = state
        .db
        .get_preference_value("oauth_redirect_port")
        .ok()
        .flatten()
        .and_then(|s| s.parse::<u16>().ok())
        .filter(|p| *p >= 1024)
        .unwrap_or(38451);

    let scopes = state
        .db
        .get_preference_value("oauth_scopes")
        .ok()
        .flatten()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "openid profile".into());

    (client_id, port, scopes)
}

#[tauri::command]
pub async fn get_oauth_config_status(
    state: State<'_, AppState>,
) -> Result<OAuthConfigStatus, AppError> {
    let (client_id, port, scopes) = resolve_oauth_prefs(&state);
    Ok(state
        .oauth
        .config_status(client_id.as_deref(), port, &scopes, &state.vault))
}

#[tauri::command]
pub async fn start_roblox_oauth_link(
    app: AppHandle,
    state: State<'_, AppState>,
    account_id: String,
) -> Result<OAuthLinkResult, AppError> {
    let (client_id_opt, port, scopes) = resolve_oauth_prefs(&state);
    let client_id = client_id_opt.ok_or_else(|| {
        AppError::Auth(
            "OAuth 2.0 no está configurado. Agrega tu Client ID oficial de Roblox Creator Hub en Settings → Accounts.".into(),
        )
    })?;

    let _ = state.db.update_account_oauth_state(
        &account_id,
        "authorization_pending",
        None,
        Some(&scopes),
        None,
        None,
        None,
        None,
        None,
        None,
    );

    if let Ok(log) = state.db.record_activity(
        "info",
        "oauth",
        "Autorización OAuth 2.0 (PKCE) iniciada en el navegador del sistema.",
    ) {
        emit_activity_logged(&app, &log);
    }

    match state
        .oauth
        .authorize_account(&account_id, &client_id, port, &scopes, &state.vault)
        .await
    {
        Ok((result, cred_ref)) => {
            state.db.update_account_oauth_state(
                &account_id,
                &result.oauth_state,
                Some(&cred_ref),
                result.scopes.as_deref(),
                result.expires_at.as_deref(),
                result.subject.as_deref(),
                result.profile_url.as_deref(),
                result.avatar_url.as_deref(),
                result.account_created_at.as_deref(),
                None,
            )?;
            let _ = state.db.record_notification(
                "authentication",
                "success",
                "Cuenta vinculada vía OAuth 2.0",
                "Autorización PKCE completada y protegida con Windows DPAPI.",
            );
            if let Ok(log) = state.db.record_activity(
                "info",
                "oauth",
                "Autorización OAuth 2.0 completada correctamente.",
            ) {
                emit_activity_logged(&app, &log);
            }
            Ok(result)
        }
        Err(err) => {
            let err_msg = err.to_string();
            let _ = state.db.update_account_oauth_state(
                &account_id,
                "authorization_error",
                None,
                None,
                None,
                None,
                None,
                None,
                None,
                Some(&err_msg),
            );
            if let Ok(log) = state
                .db
                .record_activity("error", "oauth", &format!("Error OAuth: {}", err_msg))
            {
                emit_activity_logged(&app, &log);
            }
            Err(err)
        }
    }
}

#[tauri::command]
pub async fn refresh_account_oauth(
    app: AppHandle,
    state: State<'_, AppState>,
    account_id: String,
) -> Result<OAuthLinkResult, AppError> {
    let (client_id_opt, _, _) = resolve_oauth_prefs(&state);
    let client_id = client_id_opt
        .ok_or_else(|| AppError::Auth("OAuth Client ID no configurado.".into()))?;

    let acc = state
        .db
        .get_account_by_id(&account_id)?
        .ok_or_else(|| AppError::NotFound("Perfil no encontrado".into()))?;
    let cred_ref = acc
        .credential_ref
        .ok_or_else(|| AppError::Auth("El perfil no tiene una vinculación OAuth activa.".into()))?;

    match state
        .oauth
        .refresh_account_token(&account_id, &cred_ref, &client_id, &state.vault)
        .await
    {
        Ok(res) => {
            state.db.update_account_oauth_state(
                &account_id,
                "authorized",
                Some(&cred_ref),
                res.scopes.as_deref(),
                res.expires_at.as_deref(),
                res.subject.as_deref(),
                res.profile_url.as_deref(),
                res.avatar_url.as_deref(),
                res.account_created_at.as_deref(),
                None,
            )?;
            if let Ok(log) = state
                .db
                .record_activity("info", "oauth", "Token OAuth renovado correctamente.")
            {
                emit_activity_logged(&app, &log);
            }
            Ok(res)
        }
        Err(err) => {
            let msg = err.to_string();
            let _ = state.db.update_account_oauth_state(
                &account_id,
                "expired",
                None,
                None,
                None,
                None,
                None,
                None,
                None,
                Some(&msg),
            );
            Err(err)
        }
    }
}

#[tauri::command]
pub async fn revoke_account_oauth(
    app: AppHandle,
    state: State<'_, AppState>,
    account_id: String,
) -> Result<bool, AppError> {
    let (client_id_opt, _, _) = resolve_oauth_prefs(&state);
    let acc = state
        .db
        .get_account_by_id(&account_id)?
        .ok_or_else(|| AppError::NotFound("Perfil no encontrado".into()))?;

    let remote_revoked = state
        .oauth
        .revoke_and_disconnect(acc.credential_ref.as_deref(), client_id_opt.as_deref(), &state.vault)
        .await?;

    let next_state = if remote_revoked { "revoked" } else { "disconnected" };
    state.db.update_account_oauth_state(
        &account_id,
        next_state,
        None,
        None,
        None,
        None,
        None,
        None,
        None,
        None,
    )?;

    let _ = state.db.record_notification(
        "authentication",
        "info",
        "Vinculación OAuth revocada",
        "Tokens locales eliminados de la bóveda DPAPI.",
    );
    if let Ok(log) = state.db.record_activity(
        "info",
        "oauth",
        &format!("Cuenta desvinculada de OAuth (estado: {}).", next_state),
    ) {
        emit_activity_logged(&app, &log);
    }
    Ok(remote_revoked)
}
