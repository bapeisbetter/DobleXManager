use tauri::{AppHandle, State};

use crate::database::{GameRecord, PrivateServerRecord};
use crate::errors::AppError;
use crate::events::emit_activity_logged;
use crate::modules::roblox_api::{RobloxGameDetails, RobloxGameSearchItem, RobloxServerPage};
use crate::AppState;

#[tauri::command]
pub async fn list_games(state: State<'_, AppState>) -> Result<Vec<GameRecord>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_games())
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al listar juegos: {}", err)))?
}

#[tauri::command]
pub async fn lookup_roblox_game(
    state: State<'_, AppState>,
    place_id: i64,
) -> Result<RobloxGameDetails, AppError> {
    state.roblox_api.lookup_game_by_place_id(place_id).await
}

#[tauri::command]
pub async fn search_roblox_games(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<RobloxGameSearchItem>, AppError> {
    state.roblox_api.search_games(&query, None).await
}

#[tauri::command]
pub async fn list_game_public_servers(
    state: State<'_, AppState>,
    place_id: i64,
    ascending: Option<bool>,
    cursor: Option<String>,
) -> Result<RobloxServerPage, AppError> {
    state
        .roblox_api
        .list_public_servers(place_id, None, ascending.unwrap_or(false), cursor.as_deref())
        .await
}

#[tauri::command]
pub async fn create_game(
    app: AppHandle,
    state: State<'_, AppState>,
    place_id: i64,
    name: Option<String>,
    universe_id: Option<i64>,
    is_favorite: Option<bool>,
    thumbnail_url: Option<String>,
) -> Result<GameRecord, AppError> {
    let mut final_name = name.unwrap_or_default().trim().to_string();
    let mut final_uni = universe_id;
    let mut final_thumb = thumbnail_url;

    if final_name.is_empty() {
        if let Ok(details) = state.roblox_api.lookup_game_by_place_id(place_id).await {
            final_name = details.name;
            final_uni = Some(details.universe_id);
            if final_thumb.is_none() {
                final_thumb = details.thumbnail_url;
            }
        }
    }

    if final_name.is_empty() {
        return Err(AppError::Validation(
            "Proporciona el nombre del juego o un Place ID válido en Roblox".into(),
        ));
    }

    let db = state.db.clone();
    let fav = is_favorite.unwrap_or(false);
    let (game, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let g = db.create_game(
            place_id,
            final_uni,
            &final_name,
            fav,
            final_thumb.as_deref(),
        )?;
        let log = db.record_activity(
            "info",
            "games",
            &format!("Experiencia agregada: {} (Place ID {}).", g.name, g.place_id),
        )?;
        Ok::<_, AppError>((g, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al crear juego: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(game)
}

#[tauri::command]
pub async fn update_game(
    state: State<'_, AppState>,
    id: String,
    name: String,
    is_favorite: bool,
) -> Result<GameRecord, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.update_game(&id, &name, is_favorite))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al actualizar juego: {}", err)))?
}

#[tauri::command]
pub async fn toggle_game_favorite(
    state: State<'_, AppState>,
    id: String,
) -> Result<GameRecord, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.toggle_game_favorite(&id))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al actualizar favorito: {}", err)))?
}

#[tauri::command]
pub async fn delete_game(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (deleted, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let ok = db.delete_game(&id)?;
        let log = if ok {
            Some(db.record_activity("info", "games", "Experiencia eliminada del catálogo local.")?)
        } else {
            None
        };
        Ok::<_, AppError>((ok, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar juego: {}", err)))??;

    if let Some(entry) = log_entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(deleted)
}

#[tauri::command]
pub async fn list_private_servers(
    state: State<'_, AppState>,
    game_id: Option<String>,
) -> Result<Vec<PrivateServerRecord>, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.list_private_servers(game_id.as_deref()))
        .await
        .map_err(|err| AppError::Internal(format!("Fallo al listar servidores privados: {}", err)))?
}

#[tauri::command]
pub async fn create_private_server(
    app: AppHandle,
    state: State<'_, AppState>,
    game_id: String,
    name: String,
    access_code_ref: String,
    notes: Option<String>,
) -> Result<PrivateServerRecord, AppError> {
    let db = state.db.clone();
    let (ps, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let created = db.create_private_server(
            &game_id,
            &name,
            &access_code_ref,
            notes.as_deref(),
        )?;
        let log = db.record_activity(
            "info",
            "private_servers",
            &format!("Servidor privado registrado: {}.", created.name),
        )?;
        Ok::<_, AppError>((created, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al crear servidor privado: {}", err)))??;

    emit_activity_logged(&app, &log_entry);
    Ok(ps)
}

#[tauri::command]
pub async fn update_private_server(
    state: State<'_, AppState>,
    id: String,
    name: String,
    access_code_ref: String,
    notes: Option<String>,
) -> Result<PrivateServerRecord, AppError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.update_private_server(&id, &name, &access_code_ref, notes.as_deref())
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al actualizar servidor privado: {}", err)))?
}

#[tauri::command]
pub async fn delete_private_server(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<bool, AppError> {
    let db = state.db.clone();
    let (deleted, log_entry) = tauri::async_runtime::spawn_blocking(move || {
        let ok = db.delete_private_server(&id)?;
        let log = if ok {
            Some(db.record_activity("info", "private_servers", "Servidor privado eliminado.")?)
        } else {
            None
        };
        Ok::<_, AppError>((ok, log))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Fallo al eliminar servidor privado: {}", err)))??;

    if let Some(entry) = log_entry {
        emit_activity_logged(&app, &entry);
    }
    Ok(deleted)
}
