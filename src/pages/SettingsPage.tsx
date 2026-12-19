import React, { useState } from "react";
import {
  Bell,
  Database,
  Gauge,
  HardDrive,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader } from "@/components";
import { useAppShell, useSettings } from "@/hooks/useAppStore";

type SettingsTab =
  | "general"
  | "appearance"
  | "monitoring"
  | "performance"
  | "notifications"
  | "storage"
  | "security"
  | "updates";

const TABS: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
  { id: "general", label: "General", icon: <Sliders size={14} /> },
  { id: "appearance", label: "Apariencia", icon: <Palette size={14} /> },
  { id: "monitoring", label: "Monitorización", icon: <Gauge size={14} /> },
  { id: "performance", label: "Rendimiento", icon: <HardDrive size={14} /> },
  { id: "notifications", label: "Notificaciones", icon: <Bell size={14} /> },
  { id: "storage", label: "Almacenamiento", icon: <Database size={14} /> },
  { id: "security", label: "Seguridad", icon: <ShieldCheck size={14} /> },
  { id: "updates", label: "Actualizaciones", icon: <RefreshCw size={14} /> },
];

export const SettingsPage: React.FC = () => {
  const { systemInfo } = useAppShell();
  const {
    getPref,
    autoScanEnabled,
    pollIntervalMs,
    idleIntervalMs,
    pauseWhenMinimized,
    historyLimit,
    confirmOnClose,
    notificationsEnabled,
    density,
    updatePreference,
    resetPreferences,
    createBackup,
  } = useSettings();

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);

  const handleBackup = async () => {
    const path = await createBackup();
    if (path) setLastBackupPath(path);
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-toolbar">
        <div className="dx-settings-tabs" role="tablist" aria-label="Categorías de configuración">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`dx-tab-btn ${activeTab === tab.id ? "dx-tab-btn--active" : ""}`.trim()}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RotateCcw size={13} />}
          onClick={() => void resetPreferences()}
        >
          Restaurar por defecto
        </Button>
      </div>

      {activeTab === "general" && (
        <Card>
          <CardHeader title="General" subtitle="Comportamiento principal e idioma" />
          <CardBody>
            <div className="dx-settings-list">
              <div className="dx-setting-row">
                <div>
                  <strong>Idioma de interfaz</strong>
                  <div className="dx-cell-sub">Idioma persistido en preferencias locales.</div>
                </div>
                <select
                  aria-label="Idioma"
                  className="dx-select"
                  value={getPref("language", "es")}
                  onChange={(e) => void updatePreference("language", e.target.value)}
                >
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div className="dx-setting-row">
                <div>
                  <strong>Confirmar al cerrar con procesos activos</strong>
                  <div className="dx-cell-sub">
                    Muestra un diálogo de confirmación si existen ventanas de Roblox abiertas.
                  </div>
                </div>
                <Button
                  variant={confirmOnClose ? "primary" : "secondary"}
                  size="sm"
                  onClick={() =>
                    void updatePreference("confirm_on_close", confirmOnClose ? "false" : "true")
                  }
                >
                  {confirmOnClose ? "Activado" : "Desactivado"}
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "appearance" && (
        <Card>
          <CardHeader title="Apariencia" subtitle="Tema visual y densidad de controles" />
          <CardBody>
            <div className="dx-settings-list">
              <div className="dx-setting-row">
                <div>
                  <strong>Tema visual</strong>
                  <div className="dx-cell-sub">Paleta modular oscura de DobleXManager.</div>
                </div>
                <select
                  aria-label="Tema"
                  className="dx-select"
                  value={getPref("theme", "dark")}
                  onChange={(e) => void updatePreference("theme", e.target.value)}
                >
                  <option value="dark">Oscuro (#09090D / #8B35E8)</option>
                  <option value="system">Sistema</option>
                </select>
              </div>
              <div className="dx-setting-row">
                <div>
                  <strong>Densidad de interfaz</strong>
                  <div className="dx-cell-sub">Ajusta el espaciado en tablas y tarjetas.</div>
                </div>
                <select
                  aria-label="Densidad"
                  className="dx-select"
                  value={density}
                  onChange={(e) => void updatePreference("density", e.target.value)}
                >
                  <option value="comfortable">Cómoda</option>
                  <option value="compact">Compacta</option>
                </select>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "monitoring" && (
        <Card>
          <CardHeader title="Monitorización" subtitle="Intervalos del motor centralizado" />
          <CardBody>
            <div className="dx-settings-list">
              <div className="dx-setting-row">
                <div>
                  <strong>Escaneo automático de procesos</strong>
                  <div className="dx-cell-sub">Escaneo único por ciclo en segundo plano.</div>
                </div>
                <Button
                  variant={autoScanEnabled ? "primary" : "secondary"}
                  size="sm"
                  onClick={() =>
                    void updatePreference(
                      "auto_scan_processes",
                      autoScanEnabled ? "false" : "true",
                    )
                  }
                >
                  {autoScanEnabled ? "Activado" : "Desactivado"}
                </Button>
              </div>
              <div className="dx-setting-row">
                <div>
                  <strong>Intervalo activo (ms)</strong>
                </div>
                <select
                  className="dx-select"
                  value={String(pollIntervalMs)}
                  onChange={(e) => void updatePreference("process_poll_interval_ms", e.target.value)}
                >
                  <option value="2000">2000 ms</option>
                  <option value="3000">3000 ms</option>
                  <option value="5000">5000 ms</option>
                  <option value="10000">10000 ms</option>
                </select>
              </div>
              <div className="dx-setting-row">
                <div>
                  <strong>Intervalo en segundo plano / Idle (ms)</strong>
                </div>
                <select
                  className="dx-select"
                  value={String(idleIntervalMs)}
                  onChange={(e) => void updatePreference("process_idle_interval_ms", e.target.value)}
                >
                  <option value="8000">8000 ms</option>
                  <option value="12000">12000 ms</option>
                  <option value="20000">20000 ms</option>
                  <option value="30000">30000 ms</option>
                </select>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "performance" && (
        <Card>
          <CardHeader title="Rendimiento" subtitle="Ahorro de CPU y memoria propia" />
          <CardBody>
            <div className="dx-settings-list">
              <div className="dx-setting-row">
                <div>
                  <strong>Pausar escaneo al minimizar</strong>
                  <div className="dx-cell-sub">Suspende el polling cuando la app no está visible.</div>
                </div>
                <Button
                  variant={pauseWhenMinimized ? "primary" : "secondary"}
                  size="sm"
                  onClick={() =>
                    void updatePreference(
                      "pause_when_minimized",
                      pauseWhenMinimized ? "false" : "true",
                    )
                  }
                >
                  {pauseWhenMinimized ? "Activado" : "Desactivado"}
                </Button>
              </div>
              <div className="dx-setting-row">
                <div>
                  <strong>Límite de historial de métricas</strong>
                </div>
                <select
                  className="dx-select"
                  value={String(historyLimit)}
                  onChange={(e) => void updatePreference("metrics_history_limit", e.target.value)}
                >
                  <option value="60">60 muestras</option>
                  <option value="120">120 muestras</option>
                  <option value="240">240 muestras</option>
                  <option value="360">360 muestras</option>
                </select>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "notifications" && (
        <Card>
          <CardHeader title="Notificaciones" subtitle="Deduplicación automática de avisos" />
          <CardBody>
            <div className="dx-settings-list">
              <div className="dx-setting-row">
                <div>
                  <strong>Notificaciones en interfaz</strong>
                </div>
                <Button
                  variant={notificationsEnabled ? "primary" : "secondary"}
                  size="sm"
                  onClick={() =>
                    void updatePreference(
                      "notifications_enabled",
                      notificationsEnabled ? "false" : "true",
                    )
                  }
                >
                  {notificationsEnabled ? "Activadas" : "Desactivadas"}
                </Button>
              </div>
              <div className="dx-setting-row">
                <div>
                  <strong>Notificar cambios de procesos</strong>
                </div>
                <Button
                  variant={getPref("notify_process_changes", "true") !== "false" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() =>
                    void updatePreference(
                      "notify_process_changes",
                      getPref("notify_process_changes", "true") !== "false" ? "false" : "true",
                    )
                  }
                >
                  {getPref("notify_process_changes", "true") !== "false" ? "Activado" : "Desactivado"}
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "storage" && (
        <Card>
          <CardHeader
            title="Almacenamiento SQLite"
            subtitle={`Esquema v${systemInfo?.schemaVersion ?? 3} · Modo WAL + Foreign Keys`}
          />
          <CardBody>
            <div className="dx-meta-list" style={{ marginBottom: 14 }}>
              <div className="dx-meta-row">
                <span>Ruta de base de datos</span>
                <span className="dx-cell-path">{systemInfo?.databasePath ?? "—"}</span>
              </div>
              <div className="dx-meta-row">
                <span>Retención de logs (días)</span>
                <select
                  className="dx-select"
                  value={getPref("log_retention_days", "30")}
                  onChange={(e) => void updatePreference("log_retention_days", e.target.value)}
                >
                  <option value="7">7 días</option>
                  <option value="14">14 días</option>
                  <option value="30">30 días</option>
                  <option value="90">90 días</option>
                </select>
              </div>
            </div>

            <Button variant="primary" size="sm" leftIcon={<Database size={14} />} onClick={() => void handleBackup()}>
              Crear respaldo consistente (VACUUM INTO)
            </Button>
            {lastBackupPath && (
              <div className="dx-form-hint" style={{ marginTop: 10 }}>
                Último respaldo generado: <code>{lastBackupPath}</code>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {activeTab === "security" && (
        <Card>
          <CardHeader
            title="Seguridad y Cumplimiento"
            subtitle="Política estricta sin cookies, sin contraseñas y sin evasión de mutex"
            action={
              <Badge variant={systemInfo?.vaultStatus.dpapiAvailable ? "success" : "warning"}>
                {systemInfo?.vaultStatus.dpapiAvailable ? "DPAPI Activo" : "Solo Windows DPAPI"}
              </Badge>
            }
          />
          <CardBody>
            <div className="dx-meta-list">
              <div className="dx-meta-row">
                <span>Plataforma de bóveda</span>
                <strong>{systemInfo?.vaultStatus.platform ?? "—"}</strong>
              </div>
              <div className="dx-meta-row">
                <span>Entradas DPAPI (OAuth 2.0)</span>
                <strong>{systemInfo?.vaultStatus.storedEntries ?? 0}</strong>
              </div>
              <div className="dx-meta-row">
                <span>Política activa</span>
                <span>{systemInfo?.vaultStatus.policySummary ?? "Cifrado DPAPI estricto sin fallback inseguro."}</span>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "updates" && (
        <Card>
          <CardHeader title="Actualizaciones e Información" subtitle="Versión unificada del paquete" />
          <CardBody>
            <div className="dx-meta-list">
              <div className="dx-meta-row">
                <span>Versión instalada</span>
                <strong>v{systemInfo?.version ?? "0.3.0-beta.1"}</strong>
              </div>
              <div className="dx-meta-row">
                <span>Sistema operativo / Arquitectura</span>
                <strong>
                  {systemInfo?.os ?? "windows"} / {systemInfo?.arch ?? "x86_64"}
                </strong>
              </div>
              <div className="dx-meta-row">
                <span>Canal de actualizaciones</span>
                <select
                  className="dx-select"
                  value={getPref("update_channel", "stable")}
                  onChange={(e) => void updatePreference("update_channel", e.target.value)}
                >
                  <option value="stable">Estable</option>
                  <option value="beta">Beta</option>
                </select>
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
};
