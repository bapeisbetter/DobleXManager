use tauri::{AppHandle, State};

use crate::database::{AccountGroup, AccountRecord};
use crate::errors::AppError;
use crate::events::emit_activity_logged;
use crate::modules::roblox_api::PublicRobloxUser;
use crate::AppState;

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
    let (group, entry) = tauri::async_runtime::spawn_blocking(move || {
        let group = db.create_account_group(&name, &color_hex)?;
        let entry = db.record_activity(
            "info",
            "accounts",
            &format!("Grupo de cuentas '{}' creado.", group.name),
        )?;
        Ok::<_, AppError>((group, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al crear grupo: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(group)
}

#[tauri::command]
pub async fn update_account_group(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    name: String,
    color_hex: String,
) -> Result<AccountGroup, AppError> {
    let db = state.db.clone();
    let (group, entry) = tauri::async_runtime::spawn_blocking(move || {
        let group = db.update_account_group(&id, &name, &color_hex)?;
        let entry = db.record_activity(
            "info",
            "accounts",
            &format!("Grupo de cuentas '{}' actualizado.", group.name),
        )?;
        Ok::<_, AppError>((group, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar grupo: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(group)
}

#[tauri::command]
pub async fn delete_account_group(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (deleted, entry) = tauri::async_runtime::spawn_blocking(move || {
        let deleted = db.delete_account_group(&id)?;
        let entry = if deleted {
            Some(db.record_activity(
                "info",
                "accounts",
                "Grupo de cuentas eliminado (las cuentas quedaron sin grupo).",
            )?)
        } else {
            None
        };
        Ok::<_, AppError>((deleted, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar grupo: {}", err)))??;

    if let Some(entry) = entry {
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

/// Looks up a public Roblox user profile via official `users.roblox.com` API
/// without requiring any password, cookie, or WebView session capture.
#[tauri::command]
pub async fn lookup_public_roblox_user(
    state: State<'_, AppState>,
    username: String,
) -> Result<PublicRobloxUser, AppError> {
    state.roblox_api.lookup_public_user(&username).await
}

#[tauri::command]
pub async fn create_account_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    username: String,
    display_name: Option<String>,
    roblox_user_id: Option<i64>,
    avatar_url: Option<String>,
    group_id: Option<String>,
    status: Option<String>,
    notes: Option<String>,
) -> Result<AccountRecord, AppError> {
    let db = state.db.clone();
    let (account, entry) = tauri::async_runtime::spawn_blocking(move || {
        let account = db.create_account_profile(
            &username,
            display_name.as_deref(),
            roblox_user_id,
            avatar_url.as_deref(),
            group_id.as_deref(),
            status.as_deref(),
            notes.as_deref(),
        )?;
        let entry = db.record_activity(
            "info",
            "accounts",
            &format!(
                "Perfil de cuenta @{} registrado (sin almacenamiento de cookies ni contraseñas).",
                account.username
            ),
        )?;
        Ok::<_, AppError>((account, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al crear perfil de cuenta: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(account)
}

#[tauri::command]
pub async fn update_account(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    display_name: Option<String>,
    group_id: Option<String>,
    status: Option<String>,
    notes: Option<String>,
) -> Result<AccountRecord, AppError> {
    let db = state.db.clone();
    let (account, entry) = tauri::async_runtime::spawn_blocking(move || {
        let account = db.update_account(
            &id,
            display_name.as_deref(),
            group_id.as_deref(),
            status.as_deref(),
            notes.as_deref(),
        )?;
        let entry = db.record_activity(
            "info",
            "accounts",
            &format!("Perfil de cuenta @{} actualizado.", account.username),
        )?;
        Ok::<_, AppError>((account, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar cuenta: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(account)
}

#[tauri::command]
pub async fn delete_account(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let vault = state.vault.clone();

    let (deleted, entry) = tauri::async_runtime::spawn_blocking(move || {
        let acc = db.get_account_by_id(&id)?;
        let cred_ref = acc.as_ref().and_then(|a| a.credential_ref.clone());
        let username = acc
            .as_ref()
            .map(|a| a.username.clone())
            .unwrap_or_else(|| id.clone());

        let deleted_ref = db.delete_account(&id)?;
        let deleted = true;
        if let Some(cr) = deleted_ref {
            let _ = vault.delete_secret(&cr);
        } else if let Some(cr) = cred_ref {
            let _ = vault.delete_secret(&cr);
        }

        let entry = if deleted {
            Some(db.record_activity(
                "info",
                "accounts",
                &format!("Perfil @{} eliminado de forma segura.", username),
            )?)
        } else {
            None
        };

        Ok::<_, AppError>((deleted, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar cuenta: {}", err)))??;

    if let Some(entry) = entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(deleted)
}

#[tauri::command]
pub async fn bulk_assign_account_group(
    app: AppHandle,
    state: State<'_, AppState>,
    account_ids: Vec<String>,
    group_id: Option<String>,
) -> Result<usize, AppError> {
    if account_ids.is_empty() {
        return Ok(0);
    }
    let db = state.db.clone();
    let (updated, entry) = tauri::async_runtime::spawn_blocking(move || {
        let mut count = 0usize;
        for id in &account_ids {
            if let Some(existing) = db.get_account_by_id(id)? {
                db.update_account(
                    id,
                    existing.display_name.as_deref(),
                    group_id.as_deref(),
                    Some(existing.status.as_str()),
                    existing.notes.as_deref(),
                )?;
                count += 1;
            }
        }
        let entry = db.record_activity(
            "info",
            "accounts",
            &format!("Grupo actualizado en lote para {} perfil(es).", count),
        )?;
        Ok::<_, AppError>((count, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo en asignación por lote: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(updated)
}

#[tauri::command]
pub async fn bulk_delete_accounts(
    app: AppHandle,
    state: State<'_, AppState>,
    account_ids: Vec<String>,
) -> Result<usize, AppError> {
    if account_ids.is_empty() {
        return Ok(0);
    }
    let db = state.db.clone();
    let vault = state.vault.clone();
    let (removed, entry) = tauri::async_runtime::spawn_blocking(move || {
        let mut count = 0usize;
        for id in &account_ids {
            if let Some(acc) = db.get_account_by_id(id)? {
                let deleted_ref = db.delete_account(id)?;
                count += 1;
                if let Some(cr) = deleted_ref {
                    let _ = vault.delete_secret(&cr);
                } else if let Some(cr) = acc.credential_ref {
                    let _ = vault.delete_secret(&cr);
                }
            }
        }
        let entry = db.record_activity(
            "info",
            "accounts",
            &format!("Se eliminaron {} perfil(es) de cuenta en lote.", count),
        )?;
        Ok::<_, AppError>((count, entry))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo en eliminación por lote: {}", err)))??;

    emit_activity_logged(&app, &entry);
    Ok(removed)
}
