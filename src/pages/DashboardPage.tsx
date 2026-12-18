import React from "react";
import {
  Activity,
  AppWindow,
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
import { backendService, extractErrorMessage } from "@/services/tauriClient";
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
    description: "Lanzamiento multi-instancia autenticado",
    badge: "Activo",
  },
  {
    id: "accounts",
    title: "Accounts",
    description: "Cuentas, grupos y credenciales DPAPI",
    badge: "Activo",
  },
  {
    id: "overview",
    title: "Overview",
    description: "Supervisión en vivo y Win32 Grid",
    badge: "Activo",
  },
  {
    id: "games",
    title: "Games",
    description: "Catálogo, favoritos y búsqueda Roblox",
    badge: "Activo",
  },
  {
    id: "private-servers",
    title: "Private Servers",
    description: "Enlaces VIP y códigos vinculados",
    badge: "Activo",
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
    supervisedInstances,
    backendMode,
    isInitializing,
    isScanning,
    triggerProcessScan,
    setActiveSection,
    pushNotification,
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
  const activeInstances =
    supervisedInstances.length > 0
      ? supervisedInstances.length
      : (snapshot?.totalInstances ?? 0);
  const totalMemoryMb =
    supervisedInstances.length > 0
      ? supervisedInstances.reduce((sum, item) => sum + item.memoryMb, 0)
      : (snapshot?.totalMemoryMb ?? 0);
  const recentActivity = dashboardSummary?.recentActivity ?? [];

  const handleFocusInstance = async (pid: number) => {
    try {
      await backendService.focusInstance(pid);
    } catch (err) {
      pushNotification({
        type: "error",
        title: "No se pudo enfocar la ventana",
        message: extractErrorMessage(err),
      });
    }
  };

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
                    ? `Activa (Esquema v${systemInfo?.databaseSchemaVersion ?? 2})`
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
          subtitle="Resumen en vivo de sesiones activas de Roblox supervisadas por Doble X Manager"
          action={
            <Button variant="ghost" size="sm" onClick={() => setActiveSection("overview")}>
              Abrir Overview
            </Button>
          }
        />
        <CardBody>
          {supervisedInstances.length === 0 ? (
            <EmptyState
              icon={<Monitor size={22} />}
              title="Sin instancias activas en ejecución"
              description="Cuando lances sesiones desde Open Roblox, aparecerán aquí con su cuenta, experiencia, consumo de RAM/CPU y acceso directo a la ventana."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setActiveSection("open-roblox")}
                >
                  Lanzar en Open Roblox
                </Button>
              }
            />
          ) : (
            <div className="dx-instance-grid">
              {supervisedInstances.slice(0, 6).map((inst) => (
                <div key={inst.pid} className="dx-instance-card">
                  <div className="dx-instance-card__head">
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                        {inst.accountUsername ?? `Roblox PID ${inst.pid}`}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {inst.gameName ?? (inst.placeId ? `Place ${inst.placeId}` : "Proceso detectado")}
                      </div>
                    </div>
                    <Badge variant={inst.hasWindow ? "success" : "warning"} dot>
                      PID {inst.pid}
                    </Badge>
                  </div>
                  <div className="dx-instance-card__metrics">
                    <span>RAM {inst.memoryMb.toFixed(1)} MB</span>
                    <span>CPU {inst.cpuPercent.toFixed(1)}%</span>
                  </div>
                  <div className="dx-actions-row">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!inst.hasWindow}
                      leftIcon={<AppWindow size={13} />}
                      onClick={() => void handleFocusInstance(inst.pid)}
                    >
                      Enfocar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Navegación rápida de módulos"
          subtitle="Acceso directo a las secciones operativas de Doble X Manager"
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
