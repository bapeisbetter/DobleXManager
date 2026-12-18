use std::time::Duration;

use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

use crate::database::{AccountGroup, AccountRecord};
use crate::errors::AppError;
use crate::events::{emit_account_login_result, emit_activity_logged, AccountLoginResultEvent};
use crate::modules::credentials::normalize_roblox_cookie;
use crate::modules::roblox_api::RobloxPresence;
use crate::AppState;

const LOGIN_WINDOW_LABEL: &str = "roblox-login";

#[tauri::command]
pub async fn list_account_groups(
    state: State<'_, AppState>,
) -> Result<Vec<AccountGroup>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_account_groups())
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al listar grupos: {}", err)))?
}

#[tauri::command]
pub async fn create_account_group(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    color_hex: String,
) -> Result<AccountGroup, AppError> {
    let db = state.db.clone();
    let (group, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let g = db.create_account_group(&name, &color_hex)?;
        let log = db.record_activity(
            "info",
            "accounts",
            &format!("Grupo de cuentas creado: {}", g.name),
        )?;
        Ok::<_, AppError>((g, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al crear grupo: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(group)
}

#[tauri::command]
pub async fn update_account_group(
    state: State<'_, AppState>,
    id: String,
    name: String,
    color_hex: String,
) -> Result<AccountGroup, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.update_account_group(&id, &name, &color_hex))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al actualizar grupo: {}", err)))?
}

#[tauri::command]
pub async fn delete_account_group(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (deleted, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let ok = db.delete_account_group(&id)?;
        let log = if ok {
            Some(db.record_activity("info", "accounts", "Grupo de cuentas eliminado.")?)
        } else {
            None
        };
        Ok::<_, AppError>((ok, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar grupo: {}", err)))??;

    if let Some(entry) = log_entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(deleted)
}

#[tauri::command]
pub async fn list_accounts(state: State<'_, AppState>) -> Result<Vec<AccountRecord>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_accounts())
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al listar cuentas: {}", err)))?
}

#[tauri::command]
pub async fn add_account_by_cookie(
    app: AppHandle,
    state: State<'_, AppState>,
    cookie: String,
    group_id: Option<String>,
    notes: Option<String>,
) -> Result<AccountRecord, AppError> {
    let clean_cookie = normalize_roblox_cookie(&cookie)?;
    let profile = state.roblox_api.validate_cookie(&clean_cookie).await?;

    let cred_ref = format!("rbx_user_{}", profile.user_id);
    let vault = state.vault.clone();
    let db = state.db.clone();

    let (account, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        vault.store_secret(&cred_ref, &clean_cookie)?;
        let acc = db.upsert_authenticated_account(
            profile.user_id,
            &profile.username,
            Some(&profile.display_name),
            profile.avatar_url.as_deref(),
            group_id.as_deref(),
            notes.as_deref(),
            &cred_ref,
        )?;
        let log = db.record_activity(
            "info",
            "accounts",
            &format!(
                "Cuenta @{} (ID {}) vinculada y protegida en bóveda DPAPI.",
                acc.username, profile.user_id
            ),
        )?;
        Ok::<_, AppError>((acc, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al guardar cuenta: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(account)
}

#[tauri::command]
pub async fn open_roblox_login_window(
    app: AppHandle,
    state: State<'_, AppState>,
    group_id: Option<String>,
) -> Result<(), AppError> {
    if let Some(existing) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        let _ = existing.set_focus();
        return Ok(());
    }

    let login_url = url::Url::parse("https://www.roblox.com/login")
        .map_err(|err| AppError::Internal(err.to_string()))?;

    WebviewWindowBuilder::new(&app, LOGIN_WINDOW_LABEL, WebviewUrl::External(login_url))
        .title("Doble X Manager — Iniciar sesión en Roblox")
        .inner_size(520.0, 680.0)
        .center()
        .incognito(true)
        .build()
        .map_err(|err| AppError::Internal(format!("No se pudo abrir ventana de login: {}", err)))?;

    let app_handle = app.clone();
    let roblox_api = state.roblox_api.clone();
    let vault = state.vault.clone();
    let db = state.db.clone();

    tauri::async_runtime::spawn(async move {
        let cookie_url = match url::Url::parse("https://www.roblox.com/") {
            Ok(u) => u,
            Err(_) => return,
        };

        for _ in 0..250 {
            tokio::time::sleep(Duration::from_millis(1200)).await;

            let Some(win) = app_handle.get_webview_window(LOGIN_WINDOW_LABEL) else {
                emit_account_login_result(
                    &app_handle,
                    AccountLoginResultEvent {
                        success: false,
                        account_id: None,
                        username: None,
                        message: "Inicio de sesión cancelado por el usuario.".to_string(),
                    },
                );
                return;
            };

            let Ok(cookies) = win.cookies_for_url(cookie_url.clone()) else {
                continue;
            };

            let maybe_cookie = cookies
                .into_iter()
                .find(|c| c.name() == ".ROBLOSECURITY")
                .map(|c| c.value().to_string());

            let Some(raw_cookie) = maybe_cookie else {
                continue;
            };

            let Ok(clean_cookie) = normalize_roblox_cookie(&raw_cookie) else {
                continue;
            };

            match roblox_api.validate_cookie(&clean_cookie).await {
                Ok(profile) => {
                    let cred_ref = format!("rbx_user_{}", profile.user_id);
                    let vault_c = vault.clone();
                    let db_c = db.clone();
                    let group_c = group_id.clone();

                    let persist_res = tauri::async_runtime::spawn_blocking(move || {
                        vault_c.store_secret(&cred_ref, &clean_cookie)?;
                        let acc = db_c.upsert_authenticated_account(
                            profile.user_id,
                            &profile.username,
                            Some(&profile.display_name),
                            profile.avatar_url.as_deref(),
                            group_c.as_deref(),
                            None,
                            &cred_ref,
                        )?;
                        let log = db_c.record_activity(
                            "info",
                            "accounts",
                            &format!(
                                "Cuenta @{} vinculada mediante WebView seguro.",
                                acc.username
                            ),
                        )?;
                        Ok::<_, AppError>((acc, log))
                    })
                    .await;

                    let _ = win.destroy();

                    match persist_res {
                        Ok(Ok((acc, log))) => {
                            emit_activity_logged(&app_handle, &log);
                            emit_account_login_result(
                                &app_handle,
                                AccountLoginResultEvent {
                                    success: true,
                                    account_id: Some(acc.id),
                                    username: Some(acc.username.clone()),
                                    message: format!("Cuenta @{} vinculada correctamente.", acc.username),
                                },
                            );
                        }
                        Ok(Err(err)) => {
                            emit_account_login_result(
                                &app_handle,
                                AccountLoginResultEvent {
                                    success: false,
                                    account_id: None,
                                    username: None,
                                    message: err.to_string(),
                                },
                            );
                        }
                        Err(err) => {
                            emit_account_login_result(
                                &app_handle,
                                AccountLoginResultEvent {
                                    success: false,
                                    account_id: None,
                                    username: None,
                                    message: format!("Error al guardar sesión: {}", err),
                                },
                            );
                        }
                    }
                    return;
                }
                Err(_) => {
                    // Cookie may not be finalized yet while Roblox finishes login redirects
                    continue;
                }
            }
        }

        if let Some(win) = app_handle.get_webview_window(LOGIN_WINDOW_LABEL) {
            let _ = win.destroy();
        }
        emit_account_login_result(
            &app_handle,
            AccountLoginResultEvent {
                success: false,
                account_id: None,
                username: None,
                message: "Tiempo de espera agotado para iniciar sesión en Roblox.".to_string(),
            },
        );
    });

    Ok(())
}

#[tauri::command]
pub async fn verify_account_session(
    app: AppHandle,
    state: State<'_, AppState>,
    account_id: String,
) -> Result<AccountRecord, AppError> {
    let db_read = state.db.clone();
    let vault_read = state.vault.clone();
    let id_for_read = account_id.clone();

    let (account, cookie) = tauri::async_runtime::spawn_blocking(move || {
        let acc = db_read
            .get_account_by_id(&id_for_read)?
            .ok_or_else(|| AppError::NotFound("Cuenta no encontrada".into()))?;
        let cred_ref = acc
            .credential_ref
            .as_deref()
            .ok_or_else(|| AppError::Credential("La cuenta no tiene credencial vinculada".into()))?;
        let secret = vault_read.load_secret(cred_ref)?;
        Ok::<_, AppError>((acc, secret))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al leer credencial: {}", err)))??;

    let validation = state.roblox_api.validate_cookie(&cookie).await;
    let db_write = state.db.clone();
    let acc_id = account.id.clone();
    let acc_user = account.username.clone();

    let (updated, log_entry) = tauri::async_runtime::spawn_blocking(move || match validation {
        Ok(profile) => {
            let updated = db_write.update_account_verification(
                &acc_id,
                "verified",
                Some(&profile.username),
                Some(&profile.display_name),
                profile.avatar_url.as_deref(),
            )?;
            let log = db_write.record_activity(
                "info",
                "accounts",
                &format!("Sesión verificada correctamente para @{}.", updated.username),
            )?;
            Ok::<_, AppError>((updated, log))
        }
        Err(err) => {
            let status = if err.to_string().contains("403") {
                "locked"
            } else {
                "expired"
            };
            let updated =
                db_write.update_account_verification(&acc_id, status, None, None, None)?;
            let log = db_write.record_activity(
                "warn",
                "accounts",
                &format!("Sesión inválida para @{} ({}).", acc_user, status),
            )?;
            Ok::<_, AppError>((updated, log))
        }
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar estado de cuenta: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(updated)
}

#[tauri::command]
pub async fn update_account(
    state: State<'_, AppState>,
    id: String,
    group_id: Option<String>,
    notes: Option<String>,
) -> Result<AccountRecord, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.update_account_metadata(&id, group_id.as_deref(), notes.as_deref())
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar cuenta: {}", err)))?
}

#[tauri::command]
pub async fn delete_account(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let vault = state.vault.clone();
    let (ok, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let username = db
            .get_account_by_id(&id)?
            .map(|a| a.username)
            .unwrap_or_else(|| "desconocida".to_string());
        let cred_ref = db.delete_account(&id)?;
        if let Some(cref) = cred_ref {
            let _ = vault.delete_secret(&cref);
        }
        let log = db.record_activity(
            "info",
            "accounts",
            &format!("Cuenta @{} y su credencial DPAPI eliminadas.", username),
        )?;
        Ok::<_, AppError>((true, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar cuenta: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(ok)
}

#[tauri::command]
pub async fn get_accounts_presence(
    state: State<'_, AppState>,
) -> Result<Vec<RobloxPresence>, AppError> {
    let db = state.db.clone();
    let vault = state.vault.clone();

    let (user_ids, first_cookie) = tauri::async_runtime::spawn_blocking(move || {
        let accounts = db.list_accounts()?;
        let ids: Vec<i64> = accounts.iter().filter_map(|a| a.roblox_user_id).collect();
        let cookie = accounts
            .iter()
            .filter_map(|a| a.credential_ref.as_deref())
            .find_map(|cref| vault.load_secret(cref).ok());
        Ok::<_, AppError>((ids, cookie))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al preparar consulta de presencia: {}", err)))??;

    if user_ids.is_empty() {
        return Ok(Vec::new());
    }

    state
        .roblox_api
        .fetch_presence(first_cookie.as_deref(), &user_ids)
        .await
}
