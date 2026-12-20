# DobleXManager v0.4.0

**DobleXManager** es una aplicación de escritorio para Windows construida con **Tauri 2**, **Rust**, **React 18**, **TypeScript**, **Vite 5** y **SQLite (WAL)** diseñada para organizar perfiles de cuentas de Roblox, supervisar instancias activas, administrar ventanas y espacios de trabajo multi-monitor, gestionar experiencias/servidores privados y centralizar diagnósticos y respaldos, manteniendo **cumplimiento estricto** con las [Políticas de programas de terceros de Roblox](https://en.help.roblox.com/hc/es/articles/56300668614548) y la especificación oficial de [Roblox Open Cloud OAuth 2.0](https://create.roblox.com/docs/cloud/auth/oauth2-overview).

## Novedades principales de Fase 3 (`v0.4.0`)

- **Account Center + Roblox OAuth 2.0 PKCE (`S256`)**:
  - Integración oficial con `https://apis.roblox.com/oauth/v1/authorize`, `/token`, `/token/revoke` y `/userinfo` usando `openid profile`, PKCE `S256`, verificación CSRF `state` y servidor loopback en `http://127.0.0.1:<puerto>/callback`.
  - Protección de tokens exclusivamente mediante **Windows DPAPI (`CredentialVault`)** con cero persistencia en texto plano.
  - Modelo honesto de **7 estados de autorización**: `local_only`, `authorization_pending`, `authorized`, `expired`, `revoked`, `authorization_error` y `disconnected`.
  - Separación explícita entre **Perfil Local**, **Autorización OAuth en DobleXManager** y **Sesión activa de Roblox Player**.
  - Vistas **Card** y **Table**, etiquetas, favoritos, notas, detección de duplicados, modal de detalles y acciones por lotes (incluyendo exportación JSON no sensible).
- **Groups Manager**: Página dedicada con CRUD completo, colores, iconos, contadores, orden personalizado y eliminación segura con reasignación explícita de perfiles.
- **Open Roblox integrado**: Selector de perfil con estado OAuth real y aviso transparente de que `roblox://` abre con la sesión actual de Roblox Player.
- **Process Manager 2.0 & Performance Center**: Monitor único centralizado (`ProcessMonitor`) con polling adaptativo, controles Win32 de minimizar/restaurar ventanas e historial de cierres.
- **Workspace Manager 2.0 & Game Center**: Gestión de perfiles de cuadrícula multi-monitor, catálogo de experiencias, favoritos, detalles de juego, servidores públicos y servidores privados.
- **Nuevos centros de Fase 3**:
  - **Preset Manager** (combinación de grupo, experiencias y perfil de workspace).
  - **Diagnostic & Backup Center** (verificación de integridad SQLite, respaldos consistentes `VACUUM INTO` y reporte diagnóstico sanitizado).
  - **Notification Center**, **Activity Center** y **Update Center**.
  - **Settings 2.0** con 8 categorías conectadas (tema claro/oscuro, color de acento, Client ID y puerto loopback OAuth, rendimiento y almacenamiento).

## Cumplimiento y seguridad

- Cero captura de cookies `.ROBLOSECURITY`, contraseñas o `AuthTicket`.
- Cero inyección de procesos, lectura de memoria de Roblox o bypass de mutex.
- Versión semver estrictamente numérica (`0.4.0`) compatible con compiladores WiX MSI en Windows.

## Requisitos y compilación local (Windows)

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run tauri build
```

## Documentación incluida

- [AUDIT_REPORT.md](./AUDIT_REPORT.md) — Auditoría técnica y comparativa arquitectónica (incluyendo patrones funcionales estudiados de [Roblox MultiHub](https://github.com/Roblox-MultiHub/Roblox-MultiHub) bajo licencia GPL-3.0 sin copiado de código).
- [AUTHENTICATION_REPORT.md](./AUTHENTICATION_REPORT.md) — Arquitectura y cumplimiento de Roblox OAuth 2.0 PKCE.
- [TEST_REPORT.md](./TEST_REPORT.md) — Resultados verificados de pruebas y alcance del entorno.
- [CHANGELOG.md](./CHANGELOG.md) — Historial completo de cambios.
- [RELEASE_NOTES.md](./RELEASE_NOTES.md) — Notas de lanzamiento de `v0.4.0`.
