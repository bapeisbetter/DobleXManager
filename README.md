# Doble X Manager (`v0.3.0-beta.1`)

Aplicación de escritorio profesional para **Windows 10/11 (x64)** diseñada para supervisar procesos de Roblox, organizar ventanas multi-monitor vía Win32, administrar perfiles locales, experiencias y servidores privados con **bajo consumo de recursos propios** y **cumplimiento estricto de seguridad**.

Repositorio principal: https://github.com/bapeisbetter/DobleXManager

---

## Arquitectura y Stack Tecnológico

- **Runtime de escritorio:** Tauri 2 + Rust (`rusqlite` WAL + Foreign Keys, `sysinfo`, `reqwest`, `windows-sys`, `tracing`, `thiserror`)
- **Frontend:** React 18, TypeScript estricto, Vite 5, CSS modular (`#09090D`, `#15121D`, `#8B35E8`)
- **Persistencia:** SQLite con migraciones retrocompatibles (esquema **v3**), respaldos consistentes mediante `VACUUM INTO`
- **Estado modular:** 7 stores de dominio en `src/stores/` (`NotificationStore`, `SettingsStore`, `LogsStore`, `ProcessStore`, `AccountsStore`, `GamesStore`, `WorkspaceStore`)

## Módulos Incluidos

1. **Dashboard Profesional:** KPIs en vivo, 3 gráficas históricas SVG ligeras (`MetricsChart` sin dependencias externas) para CPU Roblox, RAM Roblox y autotelemetría de DobleXManager, más actividad reciente.
2. **Process Manager (`Overview`):** Supervisión centralizada con identidad segura de proceso (`pid + startTimeSecs + exePath`), detección de ventanas bloqueadas (`IsHungAppWindow`), distinción entre procesos detectados/supervisados/lanzados, enfoque de ventana, cierre ordenado (`WM_CLOSE`) y cierre forzado solo bajo confirmación explícita.
3. **Lanzador Oficial (`Open Roblox`):** Lanzamiento explícito mediante el protocolo oficial `roblox://` hacia experiencias, servidores privados o `jobId`.
4. **Account Manager (`Accounts`):** Perfiles locales en vista tarjetas o tabla, consulta pública oficial de Roblox (sin cookies ni contraseñas), grupos con color, filtros/ordenamiento y acciones por lotes.
5. **Workspace Manager (`Workspace`):** Detección multi-monitor Win32, configurador de cuadrícula (columnas, filas, gap, margen, multi-monitor), vista previa SVG en vivo, perfiles persistentes en SQLite v3 (`workspace_profiles`) y captura/restauración de posiciones previas de ventanas.
6. **Performance Manager (`Performance`):** Autotelemetría en vivo (CPU y RAM propios de DobleXManager, estado del monitor adaptativo, latencia promedio de escaneo, errores, normalización por núcleos lógicos) y controles conectados al motor de polling adaptativo.
7. **Games & Private Servers:** Catálogo local con favoritos, buscador oficial con caché TTL y reintentos controlados (`429`/`5xx`), explorador de servidores públicos y CRUD de servidores privados.
8. **Logs y Configuración:** Filtros por nivel/categoría/búsqueda con exportación JSON y CSV; 8 categorías de configuración, restauración de valores por defecto y respaldo SQLite.

## Política de Seguridad y Cumplimiento

- **Cero captura de cookies `.ROBLOSECURITY` ni contraseñas.** No existe extracción desde WebView ni almacenamiento de credenciales de sesión de usuario.
- **Bóveda DPAPI estricta (`credentials.rs`):** Sin fallback XOR inseguro en sistemas no-Windows y borrado seguro (`zeroize`) de buffers en memoria; reservada únicamente para tokens OAuth 2.0 oficiales cuando se configuren.
- **Sin evasión de mutex ni automatización no permitida:** Se eliminaron el bypass de `ROBLOX_singletonEvent`/`ROBLOX_singletonMutex` y los placeholders de `Macros` / `Anti-AFK`.
- **Cierre seguro de procesos:** Validación de identidad antes de enfocar o cerrar procesos para evitar colisiones por reutilización de PID.

## Compilación y Desarrollo (Windows 10/11)

```bash
# Instalar dependencias frontend
npm install

# Verificación TypeScript, pruebas unitarias y build de frontend
npm run typecheck
npm run test
npm run build

# Desarrollo completo con Tauri 2 (requiere Rust stable + MSVC Build Tools en Windows)
npm run tauri:dev

# Compilación de instalador Windows (.msi / .exe)
npm run tauri:build
```

El flujo de CI en `.github/workflows/build-windows.yml` compila y valida automáticamente frontend y backend nativo en `windows-latest`.
