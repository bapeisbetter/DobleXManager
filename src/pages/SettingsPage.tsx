import React, { useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Dropdown, Input } from "@/components";
import { useAppStore } from "@/hooks/useAppStore";

const POLL_INTERVAL_OPTIONS = [
  { value: "3000", label: "3 segundos" },
  { value: "5000", label: "5 segundos (Recomendado)" },
  { value: "10000", label: "10 segundos" },
  { value: "30000", label: "30 segundos" },
];

function validateRetentionLimit(value: string): string | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return "Ingresa un número entero entre 50 y 2000.";
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < 50 || parsed > 2000) {
    return "El límite debe estar entre 50 y 2000 registros.";
  }
  return undefined;
}

export const SettingsPage: React.FC = () => {
  const { preferences, systemInfo, backendMode, updatePreference } = useAppStore();

  const prefMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const pref of preferences) {
      map[pref.key] = pref.value;
    }
    return map;
  }, [preferences]);

  const savedRetention = prefMap.log_retention_limit ?? "250";
  const [retentionDraft, setRetentionDraft] = useState<string | null>(null);
  const [isSavingRetention, setIsSavingRetention] = useState(false);

  const currentRetention = retentionDraft ?? savedRetention;
  const retentionError = validateRetentionLimit(currentRetention);
  const isRetentionUnchanged = currentRetention.trim() === savedRetention;

  const pollInterval = prefMap.process_poll_interval_ms ?? "5000";
  const autoScan = (prefMap.auto_scan_processes ?? "true") === "true";
  const confirmClose = (prefMap.confirm_on_close ?? "true") === "true";

  const handleSaveRetention = async () => {
    if (retentionError || isRetentionUnchanged || isSavingRetention) return;
    setIsSavingRetention(true);
    try {
      const ok = await updatePreference("log_retention_limit", currentRetention.trim());
      if (ok) {
        setRetentionDraft(null);
      }
    } finally {
      setIsSavingRetention(false);
    }
  };

  return (
    <div className="dx-settings-grid">
      <Card>
        <CardHeader
          title="Preferencias de Fase 1"
          subtitle="Configuración persistente validada por el backend Rust en SQLite"
        />
        <CardBody>
          <div className="dx-setting-row">
            <div className="dx-setting-row__info">
              <span className="dx-setting-row__title">Intervalo de escaneo de procesos</span>
              <span className="dx-setting-row__desc">
                Frecuencia activa del polling de procesos RobloxPlayerBeta.exe en modo escritorio.
              </span>
            </div>
            <div className="dx-setting-row__control">
              <Dropdown
                ariaLabel="Intervalo de escaneo de procesos"
                options={POLL_INTERVAL_OPTIONS}
                value={pollInterval}
                onChange={(val) => void updatePreference("process_poll_interval_ms", val)}
              />
            </div>
          </div>

          <div className="dx-setting-row">
            <div className="dx-setting-row__info">
              <span className="dx-setting-row__title">Escaneo automático al iniciar</span>
              <span className="dx-setting-row__desc">
                Controla el escaneo inicial y el polling periódico de instancias activas.
              </span>
            </div>
            <div className="dx-setting-row__control">
              <button
                type="button"
                role="switch"
                aria-checked={autoScan}
                aria-label="Escaneo automático al iniciar"
                className={`dx-toggle ${autoScan ? "dx-toggle--on" : ""}`.trim()}
                onClick={() =>
                  void updatePreference("auto_scan_processes", autoScan ? "false" : "true")
                }
              >
                <span className="dx-toggle__thumb" />
              </button>
            </div>
          </div>

          <div className="dx-setting-row">
            <div className="dx-setting-row__info">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="dx-setting-row__title">Confirmar al cerrar la aplicación</span>
                <Badge variant="success">Activo (CloseRequested)</Badge>
              </div>
              <span className="dx-setting-row__desc">
                Intercepta el cierre de la ventana principal cuando existen instancias de Roblox
                supervisadas activas, permitiendo elegir si cerrarlas o mantenerlas abiertas.
              </span>
            </div>
            <div className="dx-setting-row__control">
              <button
                type="button"
                role="switch"
                aria-checked={confirmClose}
                aria-label="Confirmar al cerrar la aplicación"
                className={`dx-toggle ${confirmClose ? "dx-toggle--on" : ""}`.trim()}
                onClick={() =>
                  void updatePreference("confirm_on_close", confirmClose ? "false" : "true")
                }
              >
                <span className="dx-toggle__thumb" />
              </button>
            </div>
          </div>

          <div className="dx-setting-row">
            <div className="dx-setting-row__info">
              <span className="dx-setting-row__title">Retención máxima de registros</span>
              <span className="dx-setting-row__desc">
                Número máximo de eventos conservados en SQLite (entre 50 y 2000).
              </span>
            </div>
            <div className="dx-setting-row__control" style={{ alignItems: "flex-start" }}>
              <div style={{ width: 160 }}>
                <Input
                  type="number"
                  min={50}
                  max={2000}
                  value={currentRetention}
                  error={retentionError}
                  onChange={(e) => setRetentionDraft(e.target.value)}
                  aria-label="Retención máxima de registros"
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                loading={isSavingRetention}
                disabled={Boolean(retentionError) || isRetentionUnchanged || isSavingRetention}
                onClick={() => void handleSaveRetention()}
              >
                Guardar
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Diagnóstico y seguridad"
          subtitle="Estado del entorno local y controles aplicados"
          action={
            <Badge variant="accent">
              <ShieldCheck size={12} aria-hidden="true" /> Privilegio mínimo
            </Badge>
          }
        />
        <CardBody>
          <div className="dx-status-list">
            <div className="dx-status-row">
              <span className="dx-status-row__label">Versión</span>
              <span className="dx-status-row__value">
                {systemInfo?.appVersion ?? "0.2.0"} ({systemInfo?.phase ?? "Fase 2/3"})
              </span>
            </div>

            <div className="dx-status-row">
              <span className="dx-status-row__label">Modo de ejecución</span>
              <Badge variant={backendMode === "tauri" ? "success" : "warning"}>
                {backendMode === "tauri" ? "Escritorio Tauri 2" : "Vista previa web"}
              </Badge>
            </div>

            <div className="dx-status-row">
              <span className="dx-status-row__label">Esquema SQLite</span>
              <span className="dx-status-row__value">
                v{systemInfo?.databaseSchemaVersion ?? 2} (WAL + Foreign Keys)
              </span>
            </div>

            <div className="dx-status-row" style={{ flexDirection: "column", alignItems: "flex-start" }}>
              <span className="dx-status-row__label">Ubicación de base de datos</span>
              <span className="dx-code-path selectable">
                {systemInfo?.databasePath ?? "No disponible"}
              </span>
            </div>

            <div className="dx-status-row" style={{ flexDirection: "column", alignItems: "flex-start" }}>
              <span className="dx-status-row__label">Política de credenciales</span>
              <span className="dx-setting-row__desc">
                SQLite almacena únicamente metadatos y referencias opacas (credential_ref). Las
                cookies .ROBLOSECURITY se cifran con Windows DPAPI y nunca se exponen en logs o IPC.
              </span>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
};
