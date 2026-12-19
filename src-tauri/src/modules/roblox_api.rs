use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::errors::AppError;

const DEFAULT_CACHE_TTL_SECS: u64 = 120;
const SERVERS_CACHE_TTL_SECS: u64 = 30;
const MAX_RETRIES: usize = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicRobloxUser {
    pub user_id: i64,
    pub username: String,
    pub display_name: String,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxGameInfo {
    pub place_id: i64,
    pub universe_id: Option<i64>,
    pub name: String,
    pub creator_name: Option<String>,
    pub playing: Option<i64>,
    pub visits: Option<i64>,
    pub max_players: Option<i64>,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicServerInfo {
    pub job_id: String,
    pub playing: i64,
    pub max_players: i64,
    pub ping: Option<i64>,
    pub fps: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiCacheStats {
    pub entries: usize,
    pub hits: u64,
    pub misses: u64,
}

struct CacheEntry {
    value: Value,
    expires_at: Instant,
}

struct CacheState {
    entries: HashMap<String, CacheEntry>,
    hits: u64,
    misses: u64,
}

/// Official public Roblox Web API client with timeouts, controlled retries (429/5xx backoff),
/// response validation, and bounded TTL caching.
///
/// Security guarantee: Uses ONLY public documented Roblox endpoints (`users.roblox.com`,
/// `apis.roblox.com`, `games.roblox.com`, `thumbnails.roblox.com`). Never handles `.ROBLOSECURITY`
/// cookies or private authentication tickets.
pub struct RobloxApiClient {
    http: Client,
    cache: Mutex<CacheState>,
}

impl RobloxApiClient {
    pub fn new() -> Result<Self, AppError> {
        let http = Client::builder()
            .user_agent("DobleXManager/0.3.0-beta.1 (+https://github.com/bapeisbetter/DobleXManager)")
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(12))
            .build()
            .map_err(|err| AppError::Network(format!("No se pudo inicializar cliente HTTP: {}", err)))?;

        Ok(Self {
            http,
            cache: Mutex::new(CacheState {
                entries: HashMap::new(),
                hits: 0,
                misses: 0,
            }),
        })
    }

    pub fn cache_stats(&self) -> ApiCacheStats {
        self.cache
            .lock()
            .map(|mut guard| {
                let now = Instant::now();
                guard.entries.retain(|_, v| v.expires_at > now);
                ApiCacheStats {
                    entries: guard.entries.len(),
                    hits: guard.hits,
                    misses: guard.misses,
                }
            })
            .unwrap_or(ApiCacheStats {
                entries: 0,
                hits: 0,
                misses: 0,
            })
    }

    pub fn clear_cache(&self) -> usize {
        self.cache
            .lock()
            .map(|mut guard| {
                let n = guard.entries.len();
                guard.entries.clear();
                n
            })
            .unwrap_or(0)
    }

    fn get_cached(&self, key: &str) -> Option<Value> {
        let mut guard = self.cache.lock().ok()?;
        let now = Instant::now();
        let hit_value = guard
            .entries
            .get(key)
            .filter(|entry| entry.expires_at > now)
            .map(|entry| entry.value.clone());
        if let Some(value) = hit_value {
            guard.hits = guard.hits.saturating_add(1);
            return Some(value);
        }
        guard.entries.remove(key);
        guard.misses = guard.misses.saturating_add(1);
        None
    }

    fn put_cached(&self, key: String, value: Value, ttl_secs: u64) {
        if let Ok(mut guard) = self.cache.lock() {
            if guard.entries.len() > 250 {
                let now = Instant::now();
                guard.entries.retain(|_, v| v.expires_at > now);
            }
            guard.entries.insert(
                key,
                CacheEntry {
                    value,
                    expires_at: Instant::now() + Duration::from_secs(ttl_secs),
                },
            );
        }
    }

    async fn get_json_with_retry(&self, url: &str) -> Result<Value, AppError> {
        let mut attempt = 0usize;
        loop {
            let response = self.http.get(url).send().await;
            match response {
                Ok(resp) => {
                    let status = resp.status();
                    if status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error() {
                        if attempt < MAX_RETRIES {
                            let delay_ms = resp
                                .headers()
                                .get("retry-after")
                                .and_then(|v| v.to_str().ok())
                                .and_then(|s| s.parse::<u64>().ok())
                                .map(|secs| secs.min(3) * 1_000)
                                .unwrap_or(450 * (attempt as u64 + 1));
                            attempt += 1;
                            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                            continue;
                        }
                        return Err(AppError::RobloxApi(format!(
                            "La API de Roblox devolvió HTTP {} tras {} reintentos (límite de solicitudes o servicio ocupado).",
                            status.as_u16(),
                            MAX_RETRIES
                        )));
                    }

                    if !status.is_success() {
                        return Err(AppError::RobloxApi(format!(
                            "La API pública de Roblox respondió HTTP {}.",
                            status.as_u16()
                        )));
                    }

                    return resp.json::<Value>().await.map_err(|err| {
                        AppError::RobloxApi(format!("Respuesta JSON inválida de Roblox: {}", err))
                    });
                }
                Err(err) => {
                    if attempt < MAX_RETRIES && (err.is_timeout() || err.is_connect()) {
                        attempt += 1;
                        tokio::time::sleep(Duration::from_millis(400 * attempt as u64)).await;
                        continue;
                    }
                    return Err(AppError::Network(format!(
                        "Error de red al consultar Roblox API: {}",
                        err
                    )));
                }
            }
        }
    }

    async fn post_json_with_retry(&self, url: &str, body: &Value) -> Result<Value, AppError> {
        let mut attempt = 0usize;
        loop {
            let response = self.http.post(url).json(body).send().await;
            match response {
                Ok(resp) => {
                    let status = resp.status();
                    if status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error() {
                        if attempt < MAX_RETRIES {
                            attempt += 1;
                            tokio::time::sleep(Duration::from_millis(450 * attempt as u64)).await;
                            continue;
                        }
                        return Err(AppError::RobloxApi(format!(
                            "La API de Roblox devolvió HTTP {} (límite de solicitudes).",
                            status.as_u16()
                        )));
                    }
                    if !status.is_success() {
                        return Err(AppError::RobloxApi(format!(
                            "La API pública de Roblox respondió HTTP {}.",
                            status.as_u16()
                        )));
                    }
                    return resp.json::<Value>().await.map_err(|err| {
                        AppError::RobloxApi(format!("Respuesta JSON inválida de Roblox: {}", err))
                    });
                }
                Err(err) => {
                    if attempt < MAX_RETRIES && (err.is_timeout() || err.is_connect()) {
                        attempt += 1;
                        tokio::time::sleep(Duration::from_millis(400 * attempt as u64)).await;
                        continue;
                    }
                    return Err(AppError::Network(format!(
                        "Error de red al consultar Roblox API: {}",
                        err
                    )));
                }
            }
        }
    }

    /// Resolves a public Roblox profile by username using official `users.roblox.com` API.
    pub async fn lookup_public_user(&self, username: &str) -> Result<PublicRobloxUser, AppError> {
        let clean = username.trim();
        if clean.len() < 3 || clean.len() > 20 {
            return Err(AppError::Validation(
                "El nombre de usuario de Roblox debe tener entre 3 y 20 caracteres".into(),
            ));
        }
        let cache_key = format!("user:{}", clean.to_ascii_lowercase());
        if let Some(cached) = self.get_cached(&cache_key) {
            if let Ok(user) = serde_json::from_value::<PublicRobloxUser>(cached) {
                return Ok(user);
            }
        }

        let body = serde_json::json!({
            "usernames": [clean],
            "excludeBannedUsers": false
        });
        let data = self
            .post_json_with_retry("https://users.roblox.com/v1/usernames/users", &body)
            .await?;

        let first = data
            .get("data")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .ok_or_else(|| {
                AppError::NotFound(format!(
                    "No se encontró ningún perfil público de Roblox para '{}'.",
                    clean
                ))
            })?;

        let user_id = first
            .get("id")
            .and_then(|v| v.as_i64())
            .ok_or_else(|| AppError::RobloxApi("Respuesta sin ID de usuario".into()))?;
        let resolved_username = first
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(clean)
            .to_string();
        let display_name = first
            .get("displayName")
            .and_then(|v| v.as_str())
            .unwrap_or(&resolved_username)
            .to_string();

        let avatar_url = self.fetch_user_avatar(user_id).await.ok().flatten();
        let user = PublicRobloxUser {
            user_id,
            username: resolved_username,
            display_name,
            avatar_url,
        };

        if let Ok(val) = serde_json::to_value(&user) {
            self.put_cached(cache_key, val, DEFAULT_CACHE_TTL_SECS);
        }
        Ok(user)
    }

    async fn fetch_user_avatar(&self, user_id: i64) -> Result<Option<String>, AppError> {
        let url = format!(
            "https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds={}&size=150x150&format=Png&isCircular=false",
            user_id
        );
        let json = self.get_json_with_retry(&url).await?;
        Ok(json
            .get("data")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("imageUrl"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(ToString::to_string))
    }

    async fn fetch_game_icon(&self, universe_id: i64) -> Result<Option<String>, AppError> {
        let url = format!(
            "https://thumbnails.roblox.com/v1/games/icons?universeIds={}&size=150x150&format=Png&isCircular=false",
            universe_id
        );
        let json = self.get_json_with_retry(&url).await?;
        Ok(json
            .get("data")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("imageUrl"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(ToString::to_string))
    }

    pub async fn lookup_game_by_place_id(&self, place_id: i64) -> Result<RobloxGameInfo, AppError> {
        if place_id <= 0 {
            return Err(AppError::Validation("El Place ID debe ser positivo".into()));
        }
        let cache_key = format!("place:{}", place_id);
        if let Some(cached) = self.get_cached(&cache_key) {
            if let Ok(info) = serde_json::from_value::<RobloxGameInfo>(cached) {
                return Ok(info);
            }
        }

        let uni_url = format!(
            "https://apis.roblox.com/universes/v1/places/{}/universe",
            place_id
        );
        let uni_json = self.get_json_with_retry(&uni_url).await?;
        let universe_id = uni_json
            .get("universeId")
            .and_then(|v| v.as_i64())
            .filter(|&id| id > 0)
            .ok_or_else(|| {
                AppError::NotFound(format!(
                    "No se encontró ninguna experiencia pública para Place ID {}.",
                    place_id
                ))
            })?;

        let games_url = format!(
            "https://games.roblox.com/v1/games?universeIds={}",
            universe_id
        );
        let games_json = self.get_json_with_retry(&games_url).await?;
        let item = games_json
            .get("data")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .ok_or_else(|| AppError::NotFound("Experiencia no encontrada en Roblox".into()))?;

        let name = item
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Experiencia de Roblox")
            .to_string();
        let creator_name = item
            .get("creator")
            .and_then(|c| c.get("name"))
            .and_then(|v| v.as_str())
            .map(ToString::to_string);
        let playing = item.get("playing").and_then(|v| v.as_i64());
        let visits = item.get("visits").and_then(|v| v.as_i64());
        let max_players = item.get("maxPlayers").and_then(|v| v.as_i64());
        let thumbnail_url = self.fetch_game_icon(universe_id).await.ok().flatten();

        let info = RobloxGameInfo {
            place_id,
            universe_id: Some(universe_id),
            name,
            creator_name,
            playing,
            visits,
            max_players,
            thumbnail_url,
        };

        if let Ok(val) = serde_json::to_value(&info) {
            self.put_cached(cache_key, val, DEFAULT_CACHE_TTL_SECS);
        }
        Ok(info)
    }

    pub async fn search_games(&self, query: &str) -> Result<Vec<RobloxGameInfo>, AppError> {
        let clean = query.trim();
        if clean.len() < 2 {
            return Err(AppError::Validation(
                "Escribe al menos 2 caracteres para buscar experiencias".into(),
            ));
        }

        // If user entered a numeric Place ID, look it up directly.
        if let Ok(pid) = clean.parse::<i64>() {
            if pid > 0 {
                return Ok(vec![self.lookup_game_by_place_id(pid).await?]);
            }
        }

        let cache_key = format!("search:{}", clean.to_ascii_lowercase());
        if let Some(cached) = self.get_cached(&cache_key) {
            if let Ok(list) = serde_json::from_value::<Vec<RobloxGameInfo>>(cached) {
                return Ok(list);
            }
        }

        let encoded = url::form_urlencoded::byte_serialize(clean.as_bytes()).collect::<String>();
        let url = format!(
            "https://apis.roblox.com/search-api/omni-search?searchQuery={}&sessionId=doblexmanager&pageType=all",
            encoded
        );
        let json = self.get_json_with_retry(&url).await?;

        let mut results: Vec<RobloxGameInfo> = Vec::new();
        if let Some(groups) = json.get("searchResults").and_then(|v| v.as_array()) {
            for group in groups {
                if let Some(contents) = group.get("contents").and_then(|v| v.as_array()) {
                    for item in contents {
                        let Some(place_id) = item.get("rootPlaceId").and_then(|v| v.as_i64()) else {
                            continue;
                        };
                        let name = item
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Experiencia")
                            .to_string();
                        let universe_id = item.get("universeId").and_then(|v| v.as_i64());
                        let creator_name = item
                            .get("creatorName")
                            .and_then(|v| v.as_str())
                            .map(ToString::to_string);
                        let playing = item.get("playerCount").and_then(|v| v.as_i64());
                        results.push(RobloxGameInfo {
                            place_id,
                            universe_id,
                            name,
                            creator_name,
                            playing,
                            visits: None,
                            max_players: None,
                            thumbnail_url: None,
                        });
                        if results.len() >= 12 {
                            break;
                        }
                    }
                }
                if results.len() >= 12 {
                    break;
                }
            }
        }

        if let Ok(val) = serde_json::to_value(&results) {
            self.put_cached(cache_key, val, DEFAULT_CACHE_TTL_SECS);
        }
        Ok(results)
    }

    pub async fn list_public_servers(
        &self,
        place_id: i64,
        limit: u32,
    ) -> Result<Vec<PublicServerInfo>, AppError> {
        if place_id <= 0 {
            return Err(AppError::Validation("El Place ID debe ser positivo".into()));
        }
        let clamped_limit = match limit {
            0..=10 => 10,
            11..=25 => 25,
            26..=50 => 50,
            _ => 100,
        };
        let cache_key = format!("servers:{}:{}", place_id, clamped_limit);
        if let Some(cached) = self.get_cached(&cache_key) {
            if let Ok(list) = serde_json::from_value::<Vec<PublicServerInfo>>(cached) {
                return Ok(list);
            }
        }

        let url = format!(
            "https://games.roblox.com/v1/games/{}/servers/Public?sortOrder=Asc&limit={}",
            place_id, clamped_limit
        );
        let json = self.get_json_with_retry(&url).await?;
        let servers: Vec<PublicServerInfo> = json
            .get("data")
            .and_then(|d| d.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let job_id = item.get("id")?.as_str()?.to_string();
                        let playing = item.get("playing").and_then(|v| v.as_i64()).unwrap_or(0);
                        let max_players =
                            item.get("maxPlayers").and_then(|v| v.as_i64()).unwrap_or(0);
                        let ping = item.get("ping").and_then(|v| v.as_i64());
                        let fps = item.get("fps").and_then(|v| v.as_f64());
                        Some(PublicServerInfo {
                            job_id,
                            playing,
                            max_players,
                            ping,
                            fps,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        if let Ok(val) = serde_json::to_value(&servers) {
            self.put_cached(cache_key, val, SERVERS_CACHE_TTL_SECS);
        }
        Ok(servers)
    }
}

#[cfg(test)]
mod tests {
    use super::RobloxApiClient;

    #[test]
    fn cache_tracks_hits_misses_and_clear() {
        let client = RobloxApiClient::new().expect("client init");
        assert!(client.get_cached("missing").is_none());
        client.put_cached("k1".into(), serde_json::json!({"ok": true}), 60);
        assert!(client.get_cached("k1").is_some());
        let stats = client.cache_stats();
        assert_eq!(stats.entries, 1);
        assert_eq!(stats.hits, 1);
        assert_eq!(stats.misses, 1);
        assert_eq!(client.clear_cache(), 1);
        assert_eq!(client.cache_stats().entries, 0);
    }
}
