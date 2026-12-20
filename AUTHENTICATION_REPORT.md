# AUTHENTICATION REPORT — Roblox OAuth 2.0 PKCE en DobleXManager (`v0.4.0`)

## 1. Principios de diseño y cumplimiento

DobleXManager separa explícitamente tres capas independientes para evitar cualquier ambigüedad o práctica insegura:

1. **Perfil Local**: Registro almacenado en SQLite (`accounts`) con metadatos locales (alias, grupo, etiquetas, favoritos, notas) e información pública consultable.
2. **Autorización OAuth 2.0 en DobleXManager**: Autorización oficial otorgada por el usuario mediante [Roblox Open Cloud OAuth 2.0](https://create.roblox.com/docs/cloud/auth/oauth2-overview) con scopes mínimos `openid profile`.
3. **Sesión activa de Roblox Player**: Sesión gestionada directamente por el cliente oficial de Roblox. Al abrir una experiencia mediante el protocolo oficial `roblox://`, Roblox Player utiliza su propia sesión autenticada; DobleXManager nunca inyecta cookies ni suplanta sesiones del cliente.

## 2. Flujo técnico oficial implementado (`src-tauri/src/modules/oauth.rs`)

Basado en [OAuth 2.0 Develop](https://create.roblox.com/docs/cloud/auth/oauth2-develop) y [OAuth 2.0 Reference](https://create.roblox.com/docs/cloud/auth/oauth2-reference):

- **Endpoints oficiales**:
  - Autorización: `GET https://apis.roblox.com/oauth/v1/authorize`
  - Intercambio y renovación de tokens: `POST https://apis.roblox.com/oauth/v1/token`
  - Revocación: `POST https://apis.roblox.com/oauth/v1/token/revoke`
  - Identidad verificada: `GET https://apis.roblox.com/oauth/v1/userinfo`
- **PKCE `S256` (RFC 7636)**:
  - Genera `code_verifier` criptográficamente aleatorio y `code_challenge = BASE64URL_NO_PAD(SHA256(code_verifier))` (`code_challenge_method=S256`).
  - Cliente de escritorio público sin `client_secret` embebido en el binario.
- **Callback Loopback + CSRF**:
  - Levanta un listener temporal en `http://127.0.0.1:<puerto>/callback` (puerto configurable en Settings, por defecto `47832`).
  - Valida coincidencia exacta del parámetro `state` antes de intercambiar el código de autorización (vida útil oficial: 1 minuto).
- **Ciclo de vida y protección de tokens**:
  - Access token (~15 minutos / `expires_in: 899`) y refresh token rotatorio de un solo uso (hasta 90 días según referencia oficial de Roblox).
  - Cifrado exclusivo mediante **Windows DPAPI** a través de `CredentialVault`; SQLite jamás almacena `access_token` ni `refresh_token`.
- **Claims de `/userinfo` soportados**: `sub`, `name`, `nickname`, `preferred_username`, `created_at`, `profile`, `picture`.

## 3. Modelo de 7 estados reales de autorización

| Estado | Significado real |
| :--- | :--- |
| `local_only` | Perfil guardado localmente sin autorización OAuth iniciada. |
| `authorization_pending` | Flujo PKCE en curso esperando respuesta del navegador en loopback. |
| `authorized` | Token OAuth vigente verificado y protegido en DPAPI. |
| `expired` | El access token caducó y requiere renovación (`refresh_roblox_oauth`) o reautorización. |
| `revoked` | El usuario revocó el token en `/oauth/v1/token/revoke` y fue eliminado de la bóveda. |
| `authorization_error` | Error real de red, estado CSRF, cancelación o Client ID no configurado (registrado en `oauth_last_error`). |
| `disconnected` | Autorización desvinculada localmente por el usuario. |

## 4. Qué está explícitamente prohibido y ausente

- Cero extracción o lectura de cookies `.ROBLOSECURITY`.
- Cero captura de contraseñas mediante WebViews o formularios embebidos.
- Cero generación/intercambio de `AuthTicket`.
- Cero bypass de mutex o manipulación de memoria de `RobloxPlayerBeta.exe`.
