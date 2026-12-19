# Changelog — Doble X Manager

## [0.3.0-beta.1] — 2026-12-19

### Cambios Críticos de Rendimiento
- **Monitorización centralizada de escaneo único (`process_monitor.rs` + `ProcessStore.tsx`):** Eliminados los escaneos duplicados de `sysinfo` que ocurrían durante el bootstrap y el polling (`scanRobloxProcesses` + `listSupervisedInstances`). Ahora `list_supervised_instances` proyecta metadatos sobre la caché del último `ProcessSnapshot`.
- **Polling adaptativo real:** Ajuste automático según visibilidad de la vista (`active`, `idle`, `paused_minimized`, `error_backoff`, `stopped`) y pausa al minimizar ventana.
- **CPU normalizado por núcleos lógicos (0–100%)** y **autotelemetría propia** de DobleXManager (CPU, RAM, duración de escaneo, promedio, errores y buffer circular de historial).
- **Descomposición del estado frontend:** `AppStore.tsx` monolítico dividido en 7 stores de dominio para evitar re-renders globales.

### Seguridad y Cumplimiento
- Eliminados por completo la captura/almacenamiento de `.ROBLOSECURITY`, el login WebView con extracción de cookies, los endpoints de `AuthTicket`, la evasión de mutex (`MultiInstanceGuard`) y los módulos placeholder `Macros` y `Anti-AFK`.
- Eliminado el fallback XOR inseguro en `credentials.rs`; bóveda DPAPI estricta en Windows con limpieza de memoria (`zeroize`).
- Lanzamiento exclusivamente mediante protocolo oficial `roblox://` con acción explícita del usuario.
- Identidad segura de procesos (`pid + start_time_secs + exe_path`) y cierre ordenado (`WM_CLOSE` con espera verificada) antes de permitir terminación forzada bajo confirmación explícita.

### Nuevas Funcionalidades y Mejoras
- **Workspace Manager:** Detección multi-monitor, cuadrícula configurable con márgenes/gaps, vista previa SVG, tabla `workspace_profiles` en SQLite v3 y captura/restauración de posiciones previas de ventanas.
- **Performance Manager:** Panel dedicado de autotelemetría, gráficas SVG propias y controles en vivo de intervalos y caché.
- **Dashboard Profesional:** KPIs + 3 gráficas históricas SVG (`MetricsChart`) sin dependencias pesadas.
- **Account Manager Seguro:** Vista tarjetas/lista, búsqueda instantánea, consulta pública oficial de Roblox, filtros/ordenamiento y acciones por lotes (asignación de grupo y borrado masivo).
- **API Pública con Caché TTL y Reintentos:** `roblox_api.rs` refactorizado a endpoints públicos oficiales con caché TTL, estadísticas y backoff controlado para `429`/`5xx`.
- **Logs y Settings:** Exportación JSON/CSV en Logs; 8 categorías organizadas en Settings, botón de restauración por defecto y respaldo SQLite consistente (`VACUUM INTO`).
- **Versionado unificado:** `0.3.0-beta.1` sincronizado en `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` y UI.
