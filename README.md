# Doble X Manager — Fase 1 (Fundación)

Aplicación de escritorio para Windows 10 (64 bits) construida con **Tauri 2**, **Rust**, **React**, **TypeScript**, **Vite**, **CSS modular** y **SQLite**, orientada a la administración estructurada de múltiples cuentas e instancias de Roblox.

## Alcance de la Fase 1

- **Proyecto base Tauri 2 + React + TypeScript + Vite** configurado para Windows 10 x64 (NSIS y MSI, WebView2 bootstrapper).
- **Identidad visual Doble X**: tema oscuro (`#09090D`, `#15121D`), acento morado (`#8B35E8`, `#6424B8`), tipografía clara, bordes discretos e iconografía Lucide.
- **Interfaz principal**: Sidebar permanente con las 10 secciones (`Dashboard`, `Open Roblox`, `Accounts`, `Overview`, `Games`, `Private Servers`, `Macros`, `Anti-AFK`, `Logs`, `Settings`) y Header con búsqueda de secciones, estado de conexión IPC, acceso rápido a configuración y perfil local.
- **Dashboard operativo**: métricas reales desde SQLite y monitor de procesos (cero cuando no hay registros), estado general del sistema, actividad reciente, espacio reservado para previsualización de instancias (Fase 2) y acceso rápido a módulos.
- **12 componentes reutilizables independientes**: `Sidebar`, `Header`, `Card`, `Button`, `Input`, `Modal`, `Dropdown`, `Badge`, `Tooltip`, `EmptyState`, `LoadingState`, `Notifications`.
- **Backend Rust modular**: comandos Tauri asíncronos (`spawn_blocking`), eventos tipados, manejo estructurado de errores (`AppError`), logging con sanitización de contenido sensible, monitor base de procesos `RobloxPlayerBeta.exe` (`sysinfo`) y capa SQLite (`rusqlite` con feature `bundled`).
- **Seguridad desde el diseño**: `capabilities/default.json` con privilegio mínimo (`core:default`, `core:event:default`), CSP estricta, validación de entradas en comandos Rust, cero contraseñas ni cookies en texto plano en SQLite o logs.

## Requisitos en Windows 10 (64 bits)

1. **Node.js** 18.18+ o 20 LTS (incluye `npm`).
2. **Rust** 1.77.2+ estable vía [rustup](https://rustup.rs/) con target `x86_64-pc-windows-msvc`.
3. **Microsoft C++ Build Tools** (Visual Studio Build Tools 2022 con carga de trabajo *Desarrollo para el escritorio con C++* y Windows 10/11 SDK).
4. **Microsoft Edge WebView2 Runtime** (incluido en Windows 10 actualizado; el instalador NSIS/MSI incluye `downloadBootstrapper` automático si faltara).
5. **Visual Studio Code** (recomendado con extensiones *rust-analyzer* y *Tauri*).

## Instalación y Desarrollo

```bash
# 1. Instalar dependencias del frontend
npm install

# 2. Ejecutar la aplicación de escritorio en modo desarrollo (inicia Vite + ventana Tauri)
npm run tauri dev
```

### Comandos útiles

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Inicia únicamente el servidor Vite en `http://localhost:1420` (vista previa web). |
| `npm run typecheck` | Verifica tipado estricto de TypeScript (`tsc --noEmit`). |
| `npm run test` | Ejecuta las pruebas unitarias y de navegación con Vitest. |
| `npm run build` | Compila TypeScript y genera el bundle de producción del frontend (`dist/`). |
| `npm run tauri dev` | Ejecuta la aplicación nativa de escritorio Tauri 2 en desarrollo. |
| `npm run tauri build` | Genera el ejecutable de Windows (`.exe`) e instaladores NSIS/MSI en `src-tauri/target/release/bundle/`. |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Ejecuta las pruebas unitarias del backend Rust (SQLite en memoria, sanitización y detección de procesos). |

## Estructura del Proyecto

```text
DobleXManager/
├── public/
│   └── doble-x-mark.svg
├── src/
│   ├── app/                  # Configuración central de navegación
│   ├── components/           # 12 componentes reutilizables independientes
│   ├── hooks/                # Hooks tipados (useAppStore)
│   ├── layouts/              # MainLayout (Sidebar + Header + Workspace + Notifications)
│   ├── pages/                # DashboardPage, LogsPage, SettingsPage, ModulePlaceholderPage
│   ├── services/             # Puente IPC Tauri 2 (tauriClient.ts)
│   ├── stores/               # Estado global de aplicación (AppStore.tsx)
│   ├── styles/               # CSS modular (variables, global, layout, components, pages)
│   ├── types/                # Tipos TypeScript de navegación y backend
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/
│   ├── capabilities/         # default.json (privilegio mínimo)
│   ├── icons/                # Iconos PNG y .ico de Doble X
│   ├── src/
│   │   ├── commands/         # Comandos IPC: dashboard, logs, settings, system
│   │   ├── database/         # SQLite (WAL, migraciones v1, repositorio validado)
│   │   ├── errors/           # AppError serializable a JSON estructurado
│   │   ├── events/           # Eventos tipados backend → frontend
│   │   ├── modules/          # logging (con sanitización) y process_monitor (sysinfo)
│   │   ├── lib.rs
│   │   └── main.rs
│   ├── build.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── tests/                    # Pruebas Vitest + React Testing Library
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## Arquitectura Resumida

1. **Capa UI (React + TypeScript + CSS)**: componentes puros y reutilizables sin lógica de sistema operativo. Toda comunicación pasa por `src/services/tauriClient.ts`.
2. **Puente IPC (Tauri 2)**: comandos asíncronos registrados en `src-tauri/src/lib.rs` y eventos en `src-tauri/src/events/mod.rs`, restringidos por `src-tauri/capabilities/default.json`.
3. **Capa de Dominio y Sistema (Rust)**:
   - `ProcessMonitor` (`sysinfo`): lectura no intrusiva de procesos `RobloxPlayerBeta.exe` en hilos de trabajo (`spawn_blocking`).
   - `Database` (`rusqlite` bundled): persistencia local SQLite en `%APPDATA%\com.doblex.manager\doble_x_manager.db` con modo WAL, claves foráneas activas y migraciones versionadas (`schema_migrations`, `app_preferences`, `account_groups`, `accounts`, `games`, `private_servers`, `activity_logs`).
   - **Seguridad de credenciales**: la tabla `accounts` únicamente almacena metadatos y un campo `credential_ref` preparado para enlazarse en Fase 2 con **Windows Credential Manager / DPAPI**; nunca guarda contraseñas ni cookies en texto plano.
