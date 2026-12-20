# Changelog

Todos los cambios notables en **DobleXManager** se documentan en este archivo.

## [0.4.0] - 2026-12-19 (Phase 3: Complete Functional Restoration & Advanced Development)

### Added
- **Oficial Roblox OAuth 2.0 PKCE (`S256`)** en `src-tauri/src/modules/oauth.rs` y `src-tauri/src/commands/oauth.rs`:
  - Flujo Authorization Code + PKCE `S256` contra `https://apis.roblox.com/oauth/v1/authorize`, `/token`, `/token/revoke` y `/userinfo`.
  - Listener loopback temporal en `127.0.0.1` con validación estricta de `state` anti-CSRF.
  - Almacenamiento cifrado con Windows DPAPI (`CredentialVault`) y rotación de refresh token.
  - 4 comandos IPC nuevos: `start_roblox_oauth`, `refresh_roblox_oauth`, `revoke_roblox_oauth`, `get_oauth_status`.
- **SQLite Schema v4** (`migrations.rs`, `repository.rs`, `database/mod.rs`):
  - Nuevas tablas `presets`, `notifications` y `backup_history`.
  - Columnas extendidas en `accounts` (`tags_json`, `is_favorite`, `oauth_subject`, `oauth_scopes`, `oauth_expires_at`, `oauth_last_error`, `last_verified_at`) y `account_groups` (`description`, `icon`, `sort_order`).
  - 24 preferencias predeterminadas conectadas a Settings 2.0.
- **Nuevos comandos Rust (`commands/tools.rs`, `commands/instances.rs`)**:
  - 18 comandos de Presets, Respaldos (`VACUUM INTO`), Diagnósticos sanitizados, Notificaciones, Actividad y Verificación de actualizaciones.
  - 2 comandos Win32 nuevos: `minimize_process_window` y `restore_process_window`.
  - Total: **75 comandos Tauri** registrados y en paridad con `src/services/tauriClient.ts`.
- **Nuevas páginas y módulos Frontend**:
  - `GroupsPage.tsx`, `PresetsPage.tsx`, `DiagnosticsPage.tsx`, `NotificationsPage.tsx`, `ActivityPage.tsx`, `UpdatesPage.tsx`.
  - `AccountsPage.tsx` renovada con vistas Card/Table, etiquetas, favoritos, detección de duplicados, modal de detalles, acciones masivas y controles OAuth 2.0 reales.
  - `OpenRobloxPage.tsx` integrada con selector de perfil, insignia de estado OAuth real y aviso transparente de sesión de Roblox Player.
  - `SettingsPage.tsx` 2.0 con 8 pestañas accesibles (`role="tab"`, `aria-selected`), tema claro/oscuro, color de acento y configuración OAuth (Client ID y puerto loopback).
- **Pruebas automatizadas**: Nueva suite `tests/phase3.test.tsx` (5 pruebas) alcanzando 15/15 pruebas Vitest en verde.
- **Documentación Phase 3**: `AUDIT_REPORT.md`, `AUTHENTICATION_REPORT.md`, `TEST_REPORT.md`, `RELEASE_NOTES.md`.

### Changed
- Versión elevada de `0.3.0-beta.1` a `0.4.0` (semver numérico compatible con WiX MSI) en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`.
- Navegación reorganizada en 16 secciones agrupadas en 4 categorías (`main`, `management`, `system`, `application`).

### Security
- Mantenida la prohibición total de extracción de `.ROBLOSECURITY`, captura de contraseñas, `AuthTicket` y manipulación de procesos/mutex de Roblox.

## [0.3.0-beta.1] - 2026-12-18
- Eliminación de login WebView por extracción de cookies y AuthTicket.
- Base modular con 7 stores, SQLite WAL, bóveda DPAPI inicial y monitor único de procesos.
