import React from "react";
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Gamepad2,
  Monitor,
  RefreshCw,
  ScrollText,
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
} from "@/components";
import { useAppStore } from "@/hooks/useAppStore";
import type { NavSectionId } from "@/types/navigation";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const MODULE_SHORTCUTS: Array<{
  id: NavSectionId;
  title: string;
  description: string;
  badge: string;
}> = [
  {
    id: "open-roblox",
    title: "Open Roblox",
    description: "Lanzamiento de instancias",
    badge: "Fase 2",
  },
  {
    id: "accounts",
    title: "Accounts",
    description: "Cuentas y grupos locales",
    badge: "Fase 2",
  },
  {
    id: "overview",
    title: "Overview",
    description: "Monitor detallado de sesiones",
    badge: "Fase 2",
  },
  {
    id: "games",
    title: "Games",
    description: "Place IDs y favoritos",
    badge: "Fase 3",
  },
  {
    id: "logs",
    title: "Logs",
    description: "Historial persistente SQLite",
    badge: "Activo",
  },
  {
    id: "settings",
    title: "Settings",
    description: "Preferencias y diagnóstico",
    badge: "Activo",
  },
];

export const DashboardPage: React.FC = () => {
  const {
    dashboardSummary,
    systemInfo,
    backendMode,
    isInitializing,
    isScanning,
    triggerProcessScan,
    setActiveSection,
  } = useAppStore();

  if (isInitializing && !dashboardSummary) {
    return (
      <Card>
        <CardBody>
          <LoadingState label="Inicializando métricas y estado del sistema..." />
        </CardBody>
      </Card>
    );
  }

  const counts = dashboardSummary?.counts ?? {
    accounts: 0,
    groups: 0,
    games: 0,
    privateServers: 0,
    activityLogs: 0,
  };

  const snapshot = dashboardSummary?.processSnapshot;
  const activeInstances = snapshot?.totalInstances ?? 0;
  const totalMemoryMb = snapshot?.totalMemoryMb ?? 0;
  const recentActivity = dashboardSummary?.recentActivity ?? [];

  return (
    <>
      <div className="dx-stats-grid" aria-label="Resumen de estadísticas">
        <Card className="dx-stat-card">
          <div className="dx-stat-card__top">
            <span>Cuentas registradas</span>
            <span className="dx-stat-card__icon" aria-hidden="true">
              <Users size={16} />
            </span>
          </div>
          <div className="dx-stat-card__value">{counts.accounts}</div>
          <div className="dx-stat-card__meta">
            {counts.groups} grupo(s) en SQLite local
          </div>
        </Card>

        <Card className="dx-stat-card">
          <div className="dx-stat-card__top">
            <span>Instancias activas</span>
            <span className="dx-stat-card__icon" aria-hidden="true">
              <Activity size={16} />
            </span>
          </div>
          <div className="dx-stat-card__value">{activeInstances}</div>
          <div className="dx-stat-card__meta">
            {activeInstances > 0
              ? `${totalMemoryMb.toFixed(1)} MB en uso`
              : "Sin procesos RobloxPlayerBeta activos"}
          </div>
        </Card>

        <Card className="dx-stat-card">
          <div className="dx-stat-card__top">
            <span>Juegos y servidores</span>
            <span className="dx-stat-card__icon" aria-hidden="true">
              <Gamepad2 size={16} />
            </span>
          </div>
          <div className="dx-stat-card__value">{counts.games}</div>
          <div className="dx-stat-card__meta">
            {counts.privateServers} servidor(es) privado(s)
          </div>
        </Card>

        <Card className="dx-stat-card">
          <div className="dx-stat-card__top">
            <span>Eventos registrados</span>
            <span className="dx-stat-card__icon" aria-hidden="true">
              <ScrollText size={16} />
            </span>
          </div>
          <div className="dx-stat-card__value">{counts.activityLogs}</div>
          <div className="dx-stat-card__meta">Historial local sanitizado</div>
        </Card>
      </div>

      <div className="dx-dashboard-grid">
        <Card>
          <CardHeader
            title="Estado general del sistema"
            subtitle="Diagnóstico en tiempo real del núcleo Tauri 2, SQLite y monitor de procesos"
            action={
              <Button
                variant="secondary"
                size="sm"
                loading={isScanning}
                onClick={() => void triggerProcessScan()}
                leftIcon={<RefreshCw size={14} />}
              >
                Escanear procesos
              </Button>
            }
          />
          <CardBody>
            <div className="dx-status-list">
              <div className="dx-status-row">
                <span className="dx-status-row__label">Comunicación IPC (Rust ↔ React)</span>
                <Badge
                  variant={backendMode === "tauri" ? "success" : "warning"}
                  dot
                >
                  {backendMode === "tauri" ? "Conectado (Tauri 2)" : "Modo vista previa web"}
                </Badge>
              </div>

              <div className="dx-status-row">
                <span className="dx-status-row__label">Base de datos SQLite local</span>
                <Badge
                  variant={dashboardSummary?.databaseReady ? "success" : "neutral"}
                  dot
                >
                  {dashboardSummary?.databaseReady
                    ? `Activa (Esquema v${systemInfo?.databaseSchemaVersion ?? 1})`
                    : "Inactiva fuera de escritorio"}
                </Badge>
              </div>

              <div className="dx-status-row">
                <span className="dx-status-row__label">Monitor de procesos Roblox</span>
                <span className="dx-status-row__value">
                  {activeInstances} detectado(s)
                  {snapshot?.scannedAt ? ` · ${formatTimestamp(snapshot.scannedAt)}` : ""}
                </span>
              </div>

              <div className="dx-status-row">
                <span className="dx-status-row__label">Entorno de ejecución</span>
                <span className="dx-status-row__value">
                  {systemInfo ? `${systemInfo.os} (${systemInfo.arch})` : "No disponible"}
                </span>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Actividad reciente"
            subtitle="Últimos eventos registrados en la base de datos local"
            action={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActiveSection("logs")}
              >
                Ver todo
              </Button>
            }
          />
          <CardBody>
            {recentActivity.length === 0 ? (
              <EmptyState
                icon={<ScrollText size={20} />}
                title="Sin actividad registrada"
                description="Los eventos de inicio, escaneo de procesos y cambios de configuración aparecerán aquí automáticamente."
              />
            ) : (
              <div className="dx-activity-list">
                {recentActivity.map((item) => (
                  <div key={item.id} className="dx-activity-item">
                    <div className="dx-activity-item__main">
                      <span className="dx-activity-item__msg">{item.message}</span>
                      <span className="dx-activity-item__meta">
                        {item.category} · {formatTimestamp(item.createdAt)}
                      </span>
                    </div>
                    <Badge
                      variant={
                        item.level === "error"
                          ? "danger"
                          : item.level === "warn"
                          ? "warning"
                          : "neutral"
                      }
                    >
                      {item.level}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Espacio de previsualización de instancias"
          subtitle="Área reservada para supervisión visual y telemetría por ventana en fases posteriores"
          action={<Badge variant="accent">Fase 2</Badge>}
        />
        <CardBody>
          <div className="dx-preview-slot">
            <Monitor size={24} color="var(--text-muted)" aria-hidden="true" />
            <div className="dx-empty-state__title">
              Previsualizaciones de instancias no habilitadas aún
            </div>
            <p className="dx-empty-state__description">
              Cuando el motor multi-instancia se incorpore en la Fase 2, este panel mostrará
              miniaturas, uso de memoria y estado en vivo de cada ventana activa de Roblox.
            </p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Navegación rápida de módulos"
          subtitle="Acceso directo a las secciones principales de Doble X Manager"
          action={
            <Badge variant="neutral">
              <Cpu size={12} aria-hidden="true" /> 10 módulos registrados
            </Badge>
          }
        />
        <CardBody>
          <div className="dx-module-links">
            {MODULE_SHORTCUTS.map((mod) => (
              <button
                key={mod.id}
                type="button"
                className="dx-module-link"
                onClick={() => setActiveSection(mod.id)}
              >
                <div className="dx-module-link__info">
                  <span className="dx-module-link__title">{mod.title}</span>
                  <span className="dx-module-link__desc">{mod.description}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Badge variant={mod.badge === "Activo" ? "accent" : "neutral"}>
                    {mod.badge}
                  </Badge>
                  <ArrowUpRight size={15} color="var(--text-muted)" aria-hidden="true" />
                </div>
              </button>
            ))}
          </div>
        </CardBody>
      </Card>
    </>
  );
};
