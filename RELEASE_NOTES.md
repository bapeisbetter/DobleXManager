# Release Notes — DobleXManager v0.4.0

**Fecha:** 2026-12-19  
**Versión:** `0.4.0` (semver numérico compatible con WiX MSI)  
**Repositorio:** [https://github.com/bapeisbetter/DobleXManager](https://github.com/bapeisbetter/DobleXManager)

## Aspectos destacados

- **Account Center + Roblox OAuth 2.0 PKCE (`S256`)**: Integración oficial con Roblox Open Cloud (`openid profile`), callback loopback local, verificación CSRF `state`, almacenamiento cifrado con Windows DPAPI y 7 estados reales de autorización.
- **Groups Manager dedicado**: Colores, iconos, contadores, orden personalizado y eliminación segura con reasignación de cuentas.
- **Open Roblox conectado**: Selección de perfil con estado OAuth transparente y aviso claro sobre la sesión de Roblox Player al abrir enlaces `roblox://`.
- **Process Manager 2.0**: Controles Win32 de minimizar/restaurar ventanas e historial de cierres manteniendo el monitor único centralizado.
- **Nuevos centros operativos**: Preset Manager, Diagnostic & Backup Center (`VACUUM INTO`), Notification Center, Activity Center, Update Center y Settings 2.0 (8 categorías, tema claro/oscuro y color de acento).
- **Base de datos SQLite Schema v4**: Migración automática segura desde v1/v2/v3 sin pérdida de datos.

## Requisitos para activar Roblox OAuth 2.0

1. Registra tu aplicación de escritorio en el Creator Hub de Roblox siguiendo la [guía oficial OAuth 2.0](https://create.roblox.com/docs/cloud/auth/oauth2-develop) con redirect URI `http://127.0.0.1:47832/callback` y scopes `openid profile`.
2. Ingresa tu **OAuth Client ID** en **Settings → Accounts / OAuth** dentro de DobleXManager.
3. Desde **Accounts**, pulsa **Autorizar con Roblox** en el perfil deseado.

## Notas de actualización desde `v0.3.0-beta.1`

- Las tablas existentes se migran automáticamente a Schema v4 al iniciar.
- No se requiere eliminar configuraciones ni respaldos anteriores.
