use std::collections::HashMap;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, COOKIE, ORIGIN, REFERER, USER_AGENT};
use reqwest::{Client, Method, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::errors::AppError;

const DEFAULT_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const TICKET_REFERER: &str = "https://www.roblox.com/games/4924922222/Brookhaven-RP";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxUserProfile {
    pub user_id: i64,
    pub username: String,
    pub display_name: String,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxPresence {
    pub user_id: i64,
    pub presence_type: i64,
    pub last_location: String,
    pub place_id: Option<i64>,
    pub game_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxGameDetails {
    pub place_id: i64,
    pub universe_id: i64,
    pub name: String,
    pub playing: i64,
    pub max_players: i64,
    pub creator_name: Option<String>,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxGameSearchItem {
    pub place_id: i64,
    pub universe_id: Option<i64>,
    pub name: String,
    pub player_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxPublicServer {
    pub id: String,
    pub playing: i64,
    pub max_players: i64,
    pub ping: Option<i64>,
    pub fps: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxServerPage {
    pub next_page_cursor: Option<String>,
    pub servers: Vec<RobloxPublicServer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedPrivateServer {
    pub place_id: i64,
    pub link_code: String,
}

pub struct RobloxApiClient {
    client: Client,
}

impl RobloxApiClient {
    pub fn new() -> Result<Self, AppError> {
        let client = Client::builder()
            .timeout(Duration::from_secs(15))
            .connect_timeout(Duration::from_secs(8))
            .user_agent(DEFAULT_UA)
            .build()
            .map_err(|err| AppError::Network(format!("No se pudo inicializar cliente HTTP: {}", err)))?;

        Ok(Self { client })
    }

    async fn send_request(
        &self,
        method: Method,
        url: &str,
        cookie: Option<&str>,
        csrf: Option<&str>,
        json_body: Option<&Value>,
        custom_referer: Option<&str>,
        omit_origin: bool,
    ) -> Result<(StatusCode, HeaderMap, String), AppError> {
        let mut headers = HeaderMap::new();
        headers.insert(USER_AGENT, HeaderValue::from_static(DEFAULT_UA));

        if let Some(c) = cookie {
            let cookie_val = format!(".ROBLOSECURITY={}", c);
            let hv = HeaderValue::from_str(&cookie_val)
                .map_err(|_| AppError::Auth("La cookie contiene caracteres no válidos para HTTP".into()))?;
            headers.insert(COOKIE, hv);
        }

        if let Some(token) = csrf {
            if let Ok(hv) = HeaderValue::from_str(token) {
                headers.insert("x-csrf-token", hv);
            }
        }

        let referer_str = custom_referer.unwrap_or("https://www.roblox.com/");
        if let Ok(hv) = HeaderValue::from_str(referer_str) {
            headers.insert(REFERER, hv);
        }

        if !omit_origin {
            headers.insert(ORIGIN, HeaderValue::from_static("https://www.roblox.com"));
        }

        let mut req = self.client.request(method, url).headers(headers);
        if let Some(body) = json_body {
            req = req.json(body);
        }

        let resp = req
            .send()
            .await
            .map_err(|err| AppError::Network(format!("Error de conexión con Roblox: {}", err)))?;

        let status = resp.status();
        let resp_headers = resp.headers().clone();
        let text = resp
            .text()
            .await
            .map_err(|err| AppError::Network(format!("Error leyendo respuesta HTTP: {}", err)))?;

        Ok((status, resp_headers, text))
    }

    async fn post_with_csrf(
        &self,
        url: &str,
        cookie: Option<&str>,
        json_body: Option<&Value>,
        custom_referer: Option<&str>,
        omit_origin: bool,
    ) -> Result<(StatusCode, HeaderMap, String), AppError> {
        let (status, headers, body) = self
            .send_request(
                Method::POST,
                url,
                cookie,
                None,
                json_body,
                custom_referer,
                omit_origin,
            )
            .await?;

        if status == StatusCode::FORBIDDEN {
            if let Some(csrf_token) = headers
                .get("x-csrf-token")
                .and_then(|v| v.to_str().ok())
                .filter(|s| !s.is_empty())
            {
                return self
                    .send_request(
                        Method::POST,
                        url,
                        cookie,
                        Some(csrf_token),
                        json_body,
                        custom_referer,
                        omit_origin,
                    )
                    .await;
            }
        }

        Ok((status, headers, body))
    }

    /// Validates `.ROBLOSECURITY` against `users.roblox.com/v1/users/authenticated` and fetches avatar.
    pub async fn validate_cookie(&self, cookie: &str) -> Result<RobloxUserProfile, AppError> {
        let (status, _, body) = self
            .send_request(
                Method::GET,
                "https://users.roblox.com/v1/users/authenticated",
                Some(cookie),
                None,
                None,
                None,
                false,
            )
            .await?;

        match status {
            StatusCode::UNAUTHORIZED => {
                return Err(AppError::Auth(
                    "La sesión de Roblox expiró o la cookie es inválida (HTTP 401)".into(),
                ));
            }
            StatusCode::FORBIDDEN => {
                return Err(AppError::Auth(
                    "Cuenta bloqueada o restringida por Roblox (HTTP 403)".into(),
                ));
            }
            StatusCode::TOO_MANY_REQUESTS => {
                return Err(AppError::Network(
                    "Límite de peticiones de Roblox alcanzado (HTTP 429). Intenta en un minuto."
                        .into(),
                ));
            }
            s if !s.is_success() => {
                return Err(AppError::Network(format!(
                    "Roblox devolvió HTTP {} al validar la sesión",
                    s.as_u16()
                )));
            }
            _ => {}
        }

        let parsed: Value = serde_json::from_str(&body)
            .map_err(|_| AppError::Network("Respuesta JSON inválida de users.roblox.com".into()))?;

        let user_id = parsed
            .get("id")
            .and_then(Value::as_i64)
            .filter(|id| *id > 0)
            .ok_or_else(|| AppError::Auth("No se pudo obtener el ID de usuario autenticado".into()))?;

        let username = parsed
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if username.is_empty() {
            return Err(AppError::Auth("Nombre de usuario vacío en respuesta de Roblox".into()));
        }

        let display_name = parsed
            .get("displayName")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&username)
            .to_string();

        let avatar_url = self
            .fetch_avatar_headshots(&[user_id])
            .await
            .ok()
            .and_then(|mut map| map.remove(&user_id));

        Ok(RobloxUserProfile {
            user_id,
            username,
            display_name,
            avatar_url,
        })
    }

    pub async fn fetch_avatar_headshots(
        &self,
        user_ids: &[i64],
    ) -> Result<HashMap<i64, String>, AppError> {
        let mut map = HashMap::new();
        if user_ids.is_empty() {
            return Ok(map);
        }

        let ids_param: String = user_ids
            .iter()
            .take(100)
            .map(|id| id.to_string())
            .collect::<Vec<_>>()
            .join(",");

        let url = format!(
            "https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds={}&size=150x150&format=Png&isCircular=false",
            ids_param
        );

        let (status, _, body) = self
            .send_request(Method::GET, &url, None, None, None, None, false)
            .await?;

        if !status.is_success() {
            return Ok(map);
        }

        if let Ok(parsed) = serde_json::from_str::<Value>(&body) {
            if let Some(items) = parsed.get("data").and_then(Value::as_array) {
                for item in items {
                    let state = item.get("state").and_then(Value::as_str).unwrap_or("");
                    if state != "Completed" {
                        continue;
                    }
                    if let (Some(target_id), Some(image_url)) = (
                        item.get("targetId").and_then(Value::as_i64),
                        item.get("imageUrl").and_then(Value::as_str),
                    ) {
                        if !image_url.is_empty() {
                            map.insert(target_id, image_url.to_string());
                        }
                    }
                }
            }
        }

        Ok(map)
    }

    /// Requests a single-use `rbx-authentication-ticket` for launching `RobloxPlayerBeta.exe`.
    /// Follows the exact Roblox-MultiHub / Roblox Account Manager header contract (no `Origin`).
    pub async fn get_auth_ticket(&self, cookie: &str) -> Result<String, AppError> {
        let empty_body = serde_json::json!({});
        let (status, headers, _) = self
            .post_with_csrf(
                "https://auth.roblox.com/v1/authentication-ticket/",
                Some(cookie),
                Some(&empty_body),
                Some(TICKET_REFERER),
                true,
            )
            .await?;

        match status {
            StatusCode::UNAUTHORIZED => {
                return Err(AppError::Auth(
                    "Cookie expirada o inválida al solicitar AuthTicket (HTTP 401)".into(),
                ));
            }
            StatusCode::FORBIDDEN => {
                return Err(AppError::Auth(
                    "Cuenta bloqueada o rechazada al solicitar AuthTicket (HTTP 403)".into(),
                ));
            }
            StatusCode::TOO_MANY_REQUESTS => {
                return Err(AppError::Network(
                    "Roblox limitó temporalmente las peticiones de ticket (HTTP 429)".into(),
                ));
            }
            s if !s.is_success() => {
                return Err(AppError::Auth(format!(
                    "No se recibió ticket de autenticación (HTTP {})",
                    s.as_u16()
                )));
            }
            _ => {}
        }

        let ticket = headers
            .get("rbx-authentication-ticket")
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::Auth("Roblox no devolvió el encabezado rbx-authentication-ticket".into())
            })?;

        Ok(ticket.to_string())
    }

    pub async fn fetch_presence(
        &self,
        cookie: Option<&str>,
        user_ids: &[i64],
    ) -> Result<Vec<RobloxPresence>, AppError> {
        let mut results = Vec::new();
        if user_ids.is_empty() {
            return Ok(results);
        }

        for chunk in user_ids.chunks(100) {
            let body = serde_json::json!({ "userIds": chunk });
            let (status, _, text) = self
                .post_with_csrf(
                    "https://presence.roblox.com/v1/presence/users",
                    cookie,
                    Some(&body),
                    None,
                    false,
                )
                .await?;

            if !status.is_success() {
                continue;
            }

            if let Ok(parsed) = serde_json::from_str::<Value>(&text) {
                if let Some(arr) = parsed.get("userPresences").and_then(Value::as_array) {
                    for item in arr {
                        if let Some(uid) = item.get("userId").and_then(Value::as_i64) {
                            results.push(RobloxPresence {
                                user_id: uid,
                                presence_type: item
                                    .get("userPresenceType")
                                    .and_then(Value::as_i64)
                                    .unwrap_or(0),
                                last_location: item
                                    .get("lastLocation")
                                    .and_then(Value::as_str)
                                    .unwrap_or("")
                                    .to_string(),
                                place_id: item.get("placeId").and_then(Value::as_i64),
                                game_id: item
                                    .get("gameId")
                                    .and_then(Value::as_str)
                                    .map(String::from),
                            });
                        }
                    }
                }
            }
        }

        Ok(results)
    }

    pub async fn lookup_game_by_place_id(
        &self,
        place_id: i64,
    ) -> Result<RobloxGameDetails, AppError> {
        if place_id <= 0 {
            return Err(AppError::Validation("El Place ID debe ser positivo".into()));
        }

        let uni_url = format!(
            "https://apis.roblox.com/universes/v1/places/{}/universe",
            place_id
        );
        let (status, _, body) = self
            .send_request(Method::GET, &uni_url, None, None, None, None, false)
            .await?;

        if !status.is_success() {
            return Err(AppError::NotFound(format!(
                "No se encontró el Place ID {} en Roblox (HTTP {})",
                place_id,
                status.as_u16()
            )));
        }

        let uni_json: Value = serde_json::from_str(&body)
            .map_err(|_| AppError::Network("Respuesta inválida al resolver universeId".into()))?;
        let universe_id = uni_json
            .get("universeId")
            .and_then(Value::as_i64)
            .filter(|u| *u > 0)
            .ok_or_else(|| {
                AppError::NotFound(format!("Place ID {} no tiene un universo asociado", place_id))
            })?;

        let games_url = format!(
            "https://games.roblox.com/v1/games?universeIds={}",
            universe_id
        );
        let (g_status, _, g_body) = self
            .send_request(Method::GET, &games_url, None, None, None, None, false)
            .await?;

        if !g_status.is_success() {
            return Err(AppError::Network(format!(
                "Error al consultar detalles del juego (HTTP {})",
                g_status.as_u16()
            )));
        }

        let g_json: Value = serde_json::from_str(&g_body)
            .map_err(|_| AppError::Network("Respuesta inválida de games.roblox.com".into()))?;

        let entry = g_json
            .get("data")
            .and_then(Value::as_array)
            .and_then(|arr| arr.first())
            .ok_or_else(|| AppError::NotFound("Experiencia no encontrada en Roblox".into()))?;

        let name = entry
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("Experiencia de Roblox")
            .to_string();
        let playing = entry.get("playing").and_then(Value::as_i64).unwrap_or(0);
        let max_players = entry.get("maxPlayers").and_then(Value::as_i64).unwrap_or(0);
        let creator_name = entry
            .get("creator")
            .and_then(|c| c.get("name"))
            .and_then(Value::as_str)
            .map(String::from);

        let thumbnail_url = self.fetch_game_icon(universe_id).await.ok().flatten();

        Ok(RobloxGameDetails {
            place_id,
            universe_id,
            name,
            playing,
            max_players,
            creator_name,
            thumbnail_url,
        })
    }

    async fn fetch_game_icon(&self, universe_id: i64) -> Result<Option<String>, AppError> {
        let url = format!(
            "https://thumbnails.roblox.com/v1/games/icons?universeIds={}&size=150x150&format=Png&isCircular=false",
            universe_id
        );
        let (status, _, body) = self
            .send_request(Method::GET, &url, None, None, None, None, false)
            .await?;
        if !status.is_success() {
            return Ok(None);
        }
        let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
        let img = parsed
            .get("data")
            .and_then(Value::as_array)
            .and_then(|a| a.first())
            .filter(|d| d.get("state").and_then(Value::as_str) == Some("Completed"))
            .and_then(|d| d.get("imageUrl"))
            .and_then(Value::as_str)
            .map(String::from);
        Ok(img)
    }

    pub async fn search_games(
        &self,
        query: &str,
        cookie: Option<&str>,
    ) -> Result<Vec<RobloxGameSearchItem>, AppError> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }

        let mut url = url::Url::parse("https://apis.roblox.com/search-api/omni-search")
            .map_err(|err| AppError::Internal(err.to_string()))?;
        url.query_pairs_mut()
            .append_pair("searchQuery", trimmed)
            .append_pair("sessionId", &uuid::Uuid::new_v4().to_string())
            .append_pair("pageType", "all");

        let (status, _, body) = self
            .send_request(Method::GET, url.as_str(), cookie, None, None, None, false)
            .await?;

        if status == StatusCode::TOO_MANY_REQUESTS {
            return Err(AppError::Network(
                "Búsqueda limitada temporalmente por Roblox (HTTP 429)".into(),
            ));
        }
        if !status.is_success() {
            return Err(AppError::Network(format!(
                "Error al buscar juegos en Roblox (HTTP {})",
                status.as_u16()
            )));
        }

        let parsed: Value = serde_json::from_str(&body)
            .map_err(|_| AppError::Network("Respuesta inválida de omni-search".into()))?;

        let mut results = Vec::new();
        collect_search_games(&parsed, &mut results, 0);
        results.truncate(20);
        Ok(results)
    }

    pub async fn list_public_servers(
        &self,
        place_id: i64,
        cookie: Option<&str>,
        ascending: bool,
        cursor: Option<&str>,
    ) -> Result<RobloxServerPage, AppError> {
        if place_id <= 0 {
            return Err(AppError::Validation("El Place ID debe ser positivo".into()));
        }

        let sort = if ascending { "Asc" } else { "Desc" };
        let mut url = url::Url::parse(&format!(
            "https://games.roblox.com/v1/games/{}/servers/Public",
            place_id
        ))
        .map_err(|err| AppError::Internal(err.to_string()))?;
        {
            let mut pairs = url.query_pairs_mut();
            pairs.append_pair("sortOrder", sort);
            pairs.append_pair("excludeFullGames", "false");
            pairs.append_pair("limit", "50");
            if let Some(c) = cursor.map(str::trim).filter(|s| !s.is_empty()) {
                pairs.append_pair("cursor", c);
            }
        }

        let (status, _, body) = self
            .send_request(Method::GET, url.as_str(), cookie, None, None, None, false)
            .await?;

        if status == StatusCode::TOO_MANY_REQUESTS {
            return Err(AppError::Network(
                "Límite de peticiones alcanzado al listar servidores (HTTP 429)".into(),
            ));
        }
        if !status.is_success() {
            return Err(AppError::Network(format!(
                "Error al consultar servidores públicos (HTTP {})",
                status.as_u16()
            )));
        }

        let parsed: Value = serde_json::from_str(&body)
            .map_err(|_| AppError::Network("Respuesta inválida de servidores públicos".into()))?;

        let next_page_cursor = parsed
            .get("nextPageCursor")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let mut servers = Vec::new();
        if let Some(arr) = parsed.get("data").and_then(Value::as_array) {
            for s in arr {
                if let Some(id) = s.get("id").and_then(Value::as_str) {
                    servers.push(RobloxPublicServer {
                        id: id.to_string(),
                        playing: s.get("playing").and_then(Value::as_i64).unwrap_or(0),
                        max_players: s.get("maxPlayers").and_then(Value::as_i64).unwrap_or(0),
                        ping: s.get("ping").and_then(Value::as_i64),
                        fps: s.get("fps").and_then(Value::as_f64),
                    });
                }
            }
        }

        Ok(RobloxServerPage {
            next_page_cursor,
            servers,
        })
    }

    /// Resolves modern Roblox share links (`https://www.roblox.com/share?code=XXXX&type=Server`)
    /// into `{ placeId, linkCode }` using `sharelinks/v1/resolve-link`.
    pub async fn resolve_private_server_share_link(
        &self,
        share_code: &str,
        cookie: &str,
    ) -> Result<ResolvedPrivateServer, AppError> {
        let clean: String = share_code
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .collect();
        if clean.is_empty() {
            return Err(AppError::Validation(
                "Código de enlace compartido de servidor privado inválido".into(),
            ));
        }

        let body = serde_json::json!({
            "linkId": clean,
            "linkType": "Server"
        });

        let (status, _, text) = self
            .post_with_csrf(
                "https://apis.roblox.com/sharelinks/v1/resolve-link",
                Some(cookie),
                Some(&body),
                None,
                false,
            )
            .await?;

        if !status.is_success() {
            return Err(AppError::Network(format!(
                "No se pudo resolver el enlace compartido del servidor privado (HTTP {})",
                status.as_u16()
            )));
        }

        let parsed: Value = serde_json::from_str(&text)
            .map_err(|_| AppError::Network("Respuesta inválida de sharelinks API".into()))?;

        let invite = parsed.get("privateServerInviteData").ok_or_else(|| {
            AppError::NotFound("El enlace no corresponde a un servidor privado válido".into())
        })?;

        let place_id = invite
            .get("placeId")
            .and_then(Value::as_i64)
            .filter(|id| *id > 0)
            .ok_or_else(|| AppError::NotFound("No se encontró placeId en el enlace privado".into()))?;

        let link_code = invite
            .get("linkCode")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| AppError::NotFound("No se encontró linkCode en el enlace privado".into()))?;

        Ok(ResolvedPrivateServer {
            place_id,
            link_code: link_code.to_string(),
        })
    }
}

fn collect_search_games(node: &Value, acc: &mut Vec<RobloxGameSearchItem>, depth: usize) {
    if depth > 8 {
        return;
    }
    match node {
        Value::Object(map) => {
            if let (Some(place_id), Some(name)) = (
                map.get("rootPlaceId").and_then(Value::as_i64),
                map.get("name").and_then(Value::as_str),
            ) {
                if place_id > 0 && !acc.iter().any(|g| g.place_id == place_id) {
                    acc.push(RobloxGameSearchItem {
                        place_id,
                        universe_id: map.get("universeId").and_then(Value::as_i64),
                        name: name.to_string(),
                        player_count: map.get("playerCount").and_then(Value::as_i64).unwrap_or(0),
                    });
                    return;
                }
            }
            for value in map.values() {
                collect_search_games(value, acc, depth + 1);
            }
        }
        Value::Array(items) => {
            for item in items {
                collect_search_games(item, acc, depth + 1);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::collect_search_games;
    use serde_json::json;

    #[test]
    fn extracts_unique_games_from_nested_omni_search_json() {
        let payload = json!({
            "searchResults": [
                {
                    "contents": [
                        { "rootPlaceId": 4924922222_i64, "universeId": 1686885941_i64, "name": "Brookhaven RP", "playerCount": 420000 },
                        { "rootPlaceId": 4924922222_i64, "universeId": 1686885941_i64, "name": "Brookhaven RP", "playerCount": 420000 },
                        { "rootPlaceId": 2753915549_i64, "universeId": 994732206_i64, "name": "Blox Fruits", "playerCount": 310000 }
                    ]
                }
            ]
        });

        let mut out = Vec::new();
        collect_search_games(&payload, &mut out, 0);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].place_id, 4924922222);
        assert_eq!(out[1].name, "Blox Fruits");
    }
}
