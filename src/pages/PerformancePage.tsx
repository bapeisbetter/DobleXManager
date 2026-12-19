import React, { useMemo } from "react";
import {
  Activity,
  Cpu,
  Gauge,
  HardDrive,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  MetricsChart,
} from "@/components";
import { useGames, useProcesses, useSettings } from "@/hooks/useAppStore";

export const PerformancePage: React.FC = () => {
  const {
    selfTelemetry,
    metricsHistory,
    scanning,
    scanProcesses,
    clearHistory,
  } = useProcesses();
  const {
    autoScanEnabled,
    pollIntervalMs,
    idleIntervalMs,
    pauseWhenMinimized,
    historyLimit,
    updatePreference,
  } = useSettings();
  const { clearApiCache } = useGames();

  const appCpuSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.appCpuPercent })),
    [metricsHistory],
  );
  const appRamSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.appMemoryMb })),
    [metricsHistory],
  );

  return (
    <div className="dx-page-stack">
      <div className="dx-kpi-grid">
        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">CPU Propio DobleXManager</span>
                <Cpu size={16} color="#22C55E" />
              </div>
              <div className="dx-kpi-item__value">
                {(selfTelemetry?.appCpuPercent ?? 0).toFixed(2)}%
              </div>
              <div className="dx-kpi-item__meta">
                PID {selfTelemetry?.appPid ?? 0} · {selfTelemetry?.cpuNormalizationCores ?? 1} núcleos
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">RAM Propia DobleXManager</span>
                <HardDrive size={16} color="#A855F7" />
              </div>
              <div className="dx-kpi-item__value">
                {(selfTelemetry?.appMemoryMb ?? 0).toFixed(1)} MB
              </div>
              <div className="dx-kpi-item__meta">
                Historial en memoria: {selfTelemetry?.historySize ?? metricsHistory.length} /{" "}
                {historyLimit}
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">Estado del Monitor</span>
                <Gauge size={16} color="#38BDF8" />
              </div>
              <div className="dx-kpi-item__value" style={{ fontSize: 18 }}>
                {selfTelemetry?.monitorState ?? "active"}
              </div>
              <div className="dx-kpi-item__meta">
                Intervalo activo:{" "}
                {selfTelemetry?.activeIntervalMs
                  ? `${(selfTelemetry.activeIntervalMs / 1000).toFixed(1)} s`
                  : "Pausado"}
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">Escaneos y Latencia</span>
                <Activity size={16} color="#F59E0B" />
              </div>
              <div className="dx-kpi-item__value">{selfTelemetry?.totalScans ?? 0}</div>
              <div className="dx-kpi-item__meta">
                Último: {selfTelemetry?.lastScanDurationMs ?? 0} ms · Prom:{" "}
                {(selfTelemetry?.avgScanDurationMs ?? 0).toFixed(1)} ms · Errores:{" "}
                {selfTelemetry?.totalErrors ?? 0}
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="dx-two-col">
        <MetricsChart
          title="CPU Propio de DobleXManager"
          subtitle={selfTelemetry?.cpuMeasurementMethod ?? "Normalizado por núcleos"}
          unit="%"
          color="#22C55E"
          points={appCpuSeries}
          maxDomain={25}
        />
        <MetricsChart
          title="Memoria Propia de DobleXManager"
          subtitle="Consumo residente del proceso principal"
          unit=" MB"
          color="#A855F7"
          points={appRamSeries}
        />
      </div>

      <Card>
        <CardHeader
          title="Controles de Polling Adaptativo y Mantenimiento"
          subtitle="Cada ajuste modifica en vivo la cadencia del motor centralizado en Rust"
          action={
            <Badge variant={autoScanEnabled ? "success" : "neutral"}>
              {autoScanEnabled ? "Auto-escaneo ON" : "Auto-escaneo OFF"}
            </Badge>
          }
        />
        <CardBody>
          <div className="dx-settings-list">
            <div className="dx-setting-row">
              <div>
                <strong>Escaneo automático adaptativo</strong>
                <div className="dx-cell-sub">
                  Escaneo único centralizado por ciclo sin duplicaciones.
                </div>
              </div>
              <Button
                variant={autoScanEnabled ? "primary" : "secondary"}
                size="sm"
                onClick={() =>
                  void updatePreference("auto_scan_processes", autoScanEnabled ? "false" : "true")
                }
              >
                {autoScanEnabled ? "Activado" : "Desactivado"}
              </Button>
            </div>

            <div className="dx-setting-row">
              <div>
                <strong>Intervalo activo (vista visible)</strong>
                <div className="dx-cell-sub">
                  Cadencia cuando ves Dashboard, Processes, Workspace o Performance.
                </div>
              </div>
              <select
                aria-label="Intervalo activo"
                className="dx-select"
                value={String(pollIntervalMs)}
                onChange={(e) => void updatePreference("process_poll_interval_ms", e.target.value)}
              >
                <option value="2000">2 segundos (Alto detalle)</option>
                <option value="3000">3 segundos (Balanceado)</option>
                <option value="5000">5 segundos (Ahorro)</option>
                <option value="10000">10 segundos (Mínimo)</option>
              </select>
            </div>

            <div className="dx-setting-row">
              <div>
                <strong>Intervalo en segundo plano (Idle)</strong>
                <div className="dx-cell-sub">
                  Cadencia reducida cuando navegas en otras pestañas.
                </div>
              </div>
              <select
                aria-label="Intervalo en segundo plano"
                className="dx-select"
                value={String(idleIntervalMs)}
                onChange={(e) => void updatePreference("process_idle_interval_ms", e.target.value)}
              >
                <option value="8000">8 segundos</option>
                <option value="12000">12 segundos (Recomendado)</option>
                <option value="20000">20 segundos</option>
                <option value="30000">30 segundos</option>
              </select>
            </div>

            <div className="dx-setting-row">
              <div>
                <strong>Pausar al minimizar ventana</strong>
                <div className="dx-cell-sub">
                  Reduce el consumo de CPU a ~0% cuando DobleXManager está minimizado.
                </div>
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
                {pauseWhenMinimized ? "Sí, pausar" : "No pausar"}
              </Button>
            </div>

            <div className="dx-setting-row">
              <div>
                <strong>Límite de historial en memoria</strong>
                <div className="dx-cell-sub">Cantidad máxima de puntos en el buffer circular.</div>
              </div>
              <select
                aria-label="Límite de historial"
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

          <div className="dx-inline-actions" style={{ marginTop: 16 }}>
            <Button
              variant="primary"
              size="sm"
              loading={scanning}
              leftIcon={<RefreshCw size={14} />}
              onClick={() => void scanProcesses(false)}
            >
              Ejecutar escaneo manual
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Trash2 size={14} />}
              onClick={() => void clearHistory()}
            >
              Limpiar historial de métricas
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Trash2 size={14} />}
              onClick={() => void clearApiCache()}
            >
              Limpiar caché de API pública
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
};
