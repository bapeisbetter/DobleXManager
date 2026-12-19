import React, { useMemo } from "react";
import {
  Activity,
  Cpu,
  Database,
  Gamepad2,
  Gauge,
  HardDrive,
  LayoutGrid,
  Play,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LoadingState,
  MetricsChart,
} from "@/components";
import {
  useAccounts,
  useAppShell,
  useGames,
  useLogs,
  useProcesses,
  useWorkspace,
} from "@/hooks/useAppStore";

function formatMonitorState(state: string): { label: string; variant: "success" | "info" | "warning" | "danger" | "neutral" } {
  switch (state) {
    case "active":
      return { label: "Activo", variant: "success" };
    case "idle":
      return { label: "Segundo plano (Idle)", variant: "info" };
    case "paused_minimized":
      return { label: "Pausado (Minimizado)", variant: "warning" };
    case "error_backoff":
      return { label: "Backoff por error", variant: "danger" };
    default:
      return { label: "Detenido", variant: "neutral" };
  }
}

export const DashboardPage: React.FC = () => {
  const { dashboardSummary, systemInfo, bootstrapping, setActiveSection } = useAppShell();
  const {
    processSnapshot,
    supervisedInstances,
    selfTelemetry,
    metricsHistory,
    scanning,
    scanProcesses,
  } = useProcesses();
  const { accounts, accountGroups } = useAccounts();
  const { games, privateServers } = useGames();
  const { workspaceProfiles } = useWorkspace();
  const { logs } = useLogs();

  const cpuSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.totalCpuPercent })),
    [metricsHistory],
  );
  const ramSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.totalMemoryMb })),
    [metricsHistory],
  );
  const appRamSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.appMemoryMb })),
    [metricsHistory],
  );

  if (bootstrapping && !dashboardSummary) {
    return <LoadingState label="Cargando telemetría y resumen operativo..." />;
  }

  const snapshot = processSnapshot ?? dashboardSummary?.processSnapshot;
  const telemetry = selfTelemetry ?? dashboardSummary?.selfTelemetry;
  const monBadge = formatMonitorState(telemetry?.monitorState ?? "stopped");
  const recentLogs = logs.slice(0, 6);

  return (
    <div className="dx-page-stack">
      <div className="dx-kpi-grid">
        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">Procesos Roblox</span>
                <Activity size={16} color="var(--accent-primary)" />
              </div>
              <div className="dx-kpi-item__value">{snapshot?.totalInstances ?? 0}</div>
              <div className="dx-kpi-item__meta">
                {supervisedInstances.filter((i) => i.managed).length} supervisado(s) · Escaneo{" "}
                {snapshot?.scanDurationMs ?? 0} ms
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">CPU Roblox (Normalizado)</span>
                <Cpu size={16} color="#38BDF8" />
              </div>
              <div className="dx-kpi-item__value">
                {(snapshot?.totalCpuPercent ?? 0).toFixed(1)}%
              </div>
              <div className="dx-kpi-item__meta">
                Escala 0–100% ({snapshot?.cpuNormalizationCores ?? 1} núcleos lógicos)
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">RAM Roblox Total</span>
                <HardDrive size={16} color="#A855F7" />
              </div>
              <div className="dx-kpi-item__value">
                {(snapshot?.totalMemoryMb ?? 0).toFixed(0)} MB
              </div>
              <div className="dx-kpi-item__meta">
                DobleXManager: {(telemetry?.appMemoryMb ?? 0).toFixed(1)} MB ·{" "}
                {(telemetry?.appCpuPercent ?? 0).toFixed(1)}% CPU
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="dx-kpi-item">
              <div className="dx-kpi-item__top">
                <span className="dx-kpi-item__label">Catálogo Local (SQLite v{systemInfo?.schemaVersion ?? 3})</span>
                <Database size={16} color="#22C55E" />
              </div>
              <div className="dx-kpi-item__value">{accounts.length + games.length}</div>
              <div className="dx-kpi-item__meta">
                {accounts.length} cuentas ({accountGroups.length} grupos) · {games.length} juegos ·{" "}
                {privateServers.length} privados · {workspaceProfiles.length} workspaces
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="dx-charts-grid">
        <MetricsChart
          title="CPU Total Roblox"
          subtitle="Serie histórica normalizada por núcleos"
          unit="%"
          color="#38BDF8"
          points={cpuSeries}
          maxDomain={100}
        />
        <MetricsChart
          title="Memoria RAM Roblox"
          subtitle="Consumo acumulado de instancias"
          unit=" MB"
          color="#8B35E8"
          points={ramSeries}
        />
        <MetricsChart
          title="Autotelemetría DobleXManager"
          subtitle={`Monitor ${monBadge.label} · ${telemetry?.totalScans ?? 0} escaneos`}
          unit=" MB"
          color="#22C55E"
          points={appRamSeries}
        />
      </div>

      <div className="dx-two-col">
        <Card>
          <CardHeader
            title="Estado del Motor y Accesos Rápidos"
            subtitle="Monitorización centralizada de escaneo único y lanzamiento oficial"
            action={
              <Badge variant={monBadge.variant}>{monBadge.label}</Badge>
            }
          />
          <CardBody>
            <div className="dx-inline-actions" style={{ marginBottom: 14 }}>
              <Button
                variant="primary"
                size="sm"
                loading={scanning}
                leftIcon={<RefreshCw size={14} />}
                onClick={() => void scanProcesses(false)}
              >
                Escanear ahora
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Play size={14} />}
                onClick={() => setActiveSection("open-roblox")}
              >
                Abrir Roblox
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<LayoutGrid size={14} />}
                onClick={() => setActiveSection("workspace")}
              >
                Workspace Win32
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Gauge size={14} />}
                onClick={() => setActiveSection("performance")}
              >
                Rendimiento
              </Button>
            </div>

            <div className="dx-meta-list">
              <div className="dx-meta-row">
                <span>Intervalo adaptativo activo</span>
                <strong>
                  {telemetry?.activeIntervalMs ? `${(telemetry.activeIntervalMs / 1000).toFixed(1)} s` : "Pausado"}
                </strong>
              </div>
              <div className="dx-meta-row">
                <span>Duración promedio de escaneo</span>
                <strong>{(telemetry?.avgScanDurationMs ?? 0).toFixed(1)} ms</strong>
              </div>
              <div className="dx-meta-row">
                <span>Seguridad de credenciales</span>
                <span className="dx-inline-badge">
                  <ShieldCheck size={14} color="#22C55E" />
                  Sin cookies .ROBLOSECURITY · DPAPI estricto
                </span>
              </div>
              <div className="dx-meta-row">
                <span>Accesos de gestión</span>
                <div className="dx-inline-actions">
                  <Button variant="ghost" size="sm" leftIcon={<Users size={13} />} onClick={() => setActiveSection("accounts")}>
                    Cuentas
                  </Button>
                  <Button variant="ghost" size="sm" leftIcon={<Gamepad2 size={13} />} onClick={() => setActiveSection("games")}>
                    Juegos
                  </Button>
                </div>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Actividad Reciente"
            subtitle="Últimos eventos persistidos en SQLite"
            action={
              <Button variant="ghost" size="sm" onClick={() => setActiveSection("logs")}>
                Ver todo
              </Button>
            }
          />
          <CardBody>
            {recentLogs.length === 0 ? (
              <EmptyState
                icon={<Activity size={24} />}
                title="Sin actividad reciente"
                description="Los eventos del sistema y escaneos aparecerán aquí."
              />
            ) : (
              <ul className="dx-activity-list">
                {recentLogs.map((entry) => (
                  <li key={entry.id} className="dx-activity-item">
                    <Badge
                      variant={
                        entry.level === "error"
                          ? "danger"
                          : entry.level === "warn"
                            ? "warning"
                            : "info"
                      }
                    >
                      {entry.category}
                    </Badge>
                    <span className="dx-activity-item__msg">{entry.message}</span>
                    <span className="dx-activity-item__time">
                      {new Date(entry.createdAt).toLocaleTimeString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
