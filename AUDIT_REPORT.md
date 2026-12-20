# AUDIT REPORT — DobleXManager Phase 3 (`v0.4.0`)

## 1. Alcance de la auditoría

Se auditó integralmente el repositorio principal [DobleXManager](https://github.com/bapeisbetter/DobleXManager) (base `v0.3.0-beta.1`) contrastándolo con:
1. Los patrones funcionales y de UX del proyecto de referencia [Roblox MultiHub](https://github.com/Roblox-MultiHub/Roblox-MultiHub) (licencia GPL-3.0; analizado únicamente a nivel de arquitectura funcional sin copiar código ni características incompatibles con las políticas de Roblox).
2. Las [Políticas de programas de terceros de Roblox](https://en.help.roblox.com/hc/es/articles/56300668614548).
3. La documentación oficial de [Roblox Open Cloud OAuth 2.0](https://create.roblox.com/docs/cloud/auth/oauth2-overview), [Implementación OAuth 2.0](https://create.roblox.com/docs/cloud/auth/oauth2-develop) y [Referencia OAuth 2.0](https://create.roblox.com/docs/cloud/auth/oauth2-reference).

## 2. Hallazgos clave en `v0.3.0-beta.1` y resolución en `v0.4.0`

| Área | Deficiencia detectada en `v0.3.0-beta.1` | Resolución implementada en `v0.4.0` |
| :--- | :--- | :--- |
| **Autenticación de cuentas** | Existía `CredentialVault` (DPAPI) pero no había flujo OAuth 2.0 implementado; las cuentas eran solo registros locales sin verificación oficial. | Implementado flujo completo **OAuth 2.0 Authorization Code + PKCE `S256`** con callback loopback, validación `state`, `/userinfo`, refresh, revoke y 7 estados honestos. |
| **Gestión de cuentas y grupos** | Sin vista de tabla, sin etiquetas, sin detección de duplicados, sin exportación no sensible y sin gestión avanzada de grupos con reasignación segura. | `AccountsPage` (Card/Table, tags, favoritos, duplicados, detalles, bulk actions) y `GroupsPage` dedicada con colores, iconos, orden y borrado seguro con reasignación. |
| **Open Roblox** | Lanzador desconectado del sistema de perfiles y sin claridad sobre la sesión activa de Roblox Player. | Selector de perfil con estado OAuth real + aviso explícito de que `roblox://` usa la sesión activa de Roblox Player. |
| **Process & Window Control** | Faltaban controles Win32 para minimizar/restaurar ventanas individuales e historial de cierres. | Añadidos `minimize_process_window`, `restore_process_window` y registro de `closeHistory` en `ProcessStore`. |
| **Módulos operativos faltantes** | No existían Presets, Centro de Diagnósticos/Respaldos dedicados, Centro de Notificaciones, Centro de Actividad ni Centro de Actualizaciones. | Implementados los 5 módulos completos con respaldo en SQLite Schema v4 y 18 comandos IPC en `commands/tools.rs`. |
| **Settings y temas** | Faltaban ajustes de OAuth (Client ID, puerto loopback) y personalización viva de tema/acento. | `SettingsPage` 2.0 con 8 categorías conectadas a 24 preferencias persistentes y variables CSS dinámicas. |
| **Compatibilidad WiX MSI** | El sufijo `-beta.1` podía generar conflictos con versiones numéricas de instaladores MSI. | Versión normalizada a semver estrictamente numérico `0.4.0` en `package.json`, `Cargo.toml` y `tauri.conf.json`. |

## 3. Auditoría estática de Rust y base de datos

- **Paridad IPC**: 75 funciones `#[tauri::command]` registradas en `src-tauri/src/lib.rs` (75/75) y mapeadas en `src/services/tauriClient.ts`.
- **Seguridad ante panics**: 0 usos de `.unwrap()` o `.expect()` en código de ejecución Rust (`src-tauri/src/`).
- **Integridad de SQLite v4**: Migración incremental v1 → v2 → v3 → v4 probada en vivo con `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA integrity_check = ok` y respaldo consistente `VACUUM INTO`.
- **Cumplimiento GPL-3.0 y Roblox ToS**: Ningún fragmento de código, recurso gráfico o técnica de bypass de [Roblox MultiHub](https://github.com/Roblox-MultiHub/Roblox-MultiHub) fue copiado; todas las integraciones usan únicamente APIs públicas u oficiales de Roblox y APIs estándar de Windows (`windows-sys`).
