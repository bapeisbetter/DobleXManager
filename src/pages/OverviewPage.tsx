import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Eye,
  EyeOff,
  Focus,
  LayoutGrid,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  MetricsChart,
  Modal,
} from "@/components";
import { useAppShell, useProcesses, useWorkspace } from "@/hooks/useAppStore";
import type { SupervisedInstance } from "@/types/backend";

function formatUptime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export const OverviewPage: React.FC = () => {
  const { searchQuery, setActiveSection } = useAppShell();
  const {
    processSnapshot,
    supervisedInstances,
    metricsHistory,
    scanning,
    scanProcesses,
    superviseProcess,
    unsuperviseProcess,
    focusInstance,
    closeInstance,
    closeAllInstances,
  } = useProcesses();
  const { applyGridLayout } = useWorkspace();

  const [originFilter, setOriginFilter] = useState<"all" | "supervised" | "detected">("all");
  const [forceTarget, setForceTarget] = useState<SupervisedInstance | null>(null);
  const [confirmCloseAll, setConfirmCloseAll] = useState<boolean>(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return supervisedInstances.filter((inst) => {
      if (originFilter === "supervised" && !inst.managed) return false;
      if (originFilter === "detected" && inst.managed) return false;
      if (!q) return true;
      return (
        String(inst.pid).includes(q) ||
        inst.name.toLowerCase().includes(q) ||
        (inst.windowTitle ?? "").toLowerCase().includes(q) ||
        (inst.accountUsername ?? "").toLowerCase().includes(q) ||
        (inst.gameName ?? "").toLowerCase().includes(q)
      );
    });
  }, [supervisedInstances, originFilter, searchQuery]);

  const cpuSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.totalCpuPercent })),
    [metricsHistory],
  );
  const ramSeries = useMemo(
    () => metricsHistory.map((pt) => ({ label: pt.timestamp, value: pt.totalMemoryMb })),
    [metricsHistory],
  );

  return (
    <div className="dx-page-stack">
      <div className="dx-toolbar">
        <div className="dx-inline-actions">
          <Button
            variant={originFilter === "all" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setOriginFilter("all")}
          >
            Todos ({supervisedInstances.length})
          </Button>
          <Button
            variant={originFilter === "supervised" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setOriginFilter("supervised")}
          >
            Supervisados ({supervisedInstances.filter((i) => i.managed).length})
          </Button>
          <Button
            variant={originFilter === "detected" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setOriginFilter("detected")}
          >
            Detectados ({supervisedInstances.filter((i) => !i.managed).length})
          </Button>
        </div>

        <div className="dx-inline-actions">
          <Button
            variant="secondary"
            size="sm"
            loading={scanning}
            leftIcon={<RefreshCw size={14} />}
            onClick={() => void scanProcesses(false)}
          >
            Escanear
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<LayoutGrid size={14} />}
            onClick={() => void applyGridLayout({ gap: 8, margin: 8 })}
          >
            Acomodar Grid
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={supervisedInstances.length === 0}
            leftIcon={<XCircle size={14} />}
            onClick={() => setConfirmCloseAll(true)}
          >
            Cerrar todos
          </Button>
        </div>
      </div>

      <div className="dx-two-col">
        <MetricsChart
          title="CPU Procesos Roblox"
          subtitle={`Normalizado (${processSnapshot?.cpuNormalizationCores ?? 1} núcleos)`}
          unit="%"
          color="#38BDF8"
          points={cpuSeries}
          maxDomain={100}
        />
        <MetricsChart
          title="RAM Procesos Roblox"
          subtitle={`Último escaneo: ${processSnapshot?.scanDurationMs ?? 0} ms`}
          unit=" MB"
          color="#8B35E8"
          points={ramSeries}
        />
      </div>

      <Card>
        <CardHeader
          title="Procesos Roblox Detectados y Supervisados"
          subtitle="Identidad verificada por PID + startTimeSecs + ruta de ejecutable (protección contra reutilización de PID)"
          action={
            <Button variant="ghost" size="sm" onClick={() => setActiveSection("open-roblox")}>
              Lanzar experiencia
            </Button>
          }
        />
        <CardBody>
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Activity size={26} />}
              title="No hay procesos de Roblox activos"
              description="Cuando abras Roblox desde el lanzador oficial o manualmente en Windows, aparecerá aquí con su ventana, CPU, RAM y acciones seguras."
            />
          ) : (
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>PID / Origen</th>
                    <th>Ventana y Ruta</th>
                    <th>Estado</th>
                    <th>CPU / RAM</th>
                    <th>Uptime</th>
                    <th>Acciones Seguras</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((inst) => (
                    <tr key={inst.instanceId}>
                      <td>
                        <div className="dx-cell-main">
                          <strong>PID {inst.pid}</strong>
                          <Badge variant={inst.managed ? "accent" : "neutral"}>
                            {inst.origin === "launched"
                              ? "Lanzado"
                              : inst.managed
                                ? "Supervisado"
                                : "Detectado"}
                          </Badge>
                        </div>
                        <div className="dx-cell-sub">{inst.name}</div>
                      </td>
                      <td>
                        <div className="dx-cell-main">
                          {inst.windowTitle || (inst.hasWindow ? "Ventana sin título" : "Sin ventana visible")}
                        </div>
                        <div className="dx-cell-sub">
                          {inst.monitorIndex !== null ? `Monitor #${inst.monitorIndex + 1}` : "Monitor N/A"}
                          {inst.windowRect
                            ? ` · ${inst.windowRect.right - inst.windowRect.left}×${inst.windowRect.bottom - inst.windowRect.top}`
                            : ""}
                          {inst.isMinimized ? " · Minimizada" : ""}
                        </div>
                        {inst.exePath && <div className="dx-cell-path">{inst.exePath}</div>}
                      </td>
                      <td>
                        {inst.status === "not_responding" ? (
                          <Badge variant="danger">
                            <AlertTriangle size={12} /> No responde
                          </Badge>
                        ) : (
                          <Badge variant="success">En ejecución</Badge>
                        )}
                      </td>
                      <td>
                        <div className="dx-cell-main">{inst.cpuPercent.toFixed(1)}% CPU</div>
                        <div className="dx-cell-sub">{inst.memoryMb.toFixed(0)} MB RAM</div>
                      </td>
                      <td>{formatUptime(inst.runTimeSecs)}</td>
                      <td>
                        <div className="dx-inline-actions">
                          {inst.managed ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Dejar de supervisar"
                              leftIcon={<EyeOff size={13} />}
                              onClick={() => void unsuperviseProcess(inst.instanceId)}
                            >
                              Soltar
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Marcar como supervisado"
                              leftIcon={<Eye size={13} />}
                              onClick={() =>
                                void superviseProcess({
                                  pid: inst.pid,
                                  startTimeSecs: inst.startTimeSecs,
                                })
                              }
                            >
                              Supervisar
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!inst.hasWindow}
                            leftIcon={<Focus size={13} />}
                            onClick={() => void focusInstance(inst.pid, inst.startTimeSecs)}
                          >
                            Enfocar
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void closeInstance(inst.pid, inst.startTimeSecs, false)}
                          >
                            Cerrar
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            title="Requiere confirmación explícita"
                            leftIcon={<ShieldAlert size={13} />}
                            onClick={() => setForceTarget(inst)}
                          >
                            Forzar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={forceTarget !== null}
        title="Confirmar cierre forzado de proceso"
        onClose={() => setForceTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setForceTarget(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (forceTarget) {
                  void closeInstance(forceTarget.pid, forceTarget.startTimeSecs, true);
                  setForceTarget(null);
                }
              }}
            >
              Terminar proceso (Forzar)
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Se enviará primero cierre ordenado (<code>WM_CLOSE</code>) y, si no responde, se terminará
          forzosamente el proceso <strong>PID {forceTarget?.pid}</strong> ({forceTarget?.name})
          verificando previamente su identidad. ¿Deseas continuar?
        </p>
      </Modal>

      <Modal
        open={confirmCloseAll}
        title="Cerrar todos los procesos de Roblox"
        onClose={() => setConfirmCloseAll(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmCloseAll(false)}>
              Cancelar
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                void closeAllInstances(false);
                setConfirmCloseAll(false);
              }}
            >
              Cierre ordenado (WM_CLOSE)
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                void closeAllInstances(true);
                setConfirmCloseAll(false);
              }}
            >
              Forzar cierre de todos
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Hay <strong>{supervisedInstances.length}</strong> proceso(s) detectados. Se recomienda
          intentar primero el cierre ordenado.
        </p>
      </Modal>
    </div>
  );
};
