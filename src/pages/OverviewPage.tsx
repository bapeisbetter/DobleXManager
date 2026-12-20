import React, { useMemo, useState } from "react";
import {
  Activity,
  Eye,
  Maximize2,
  Minimize2,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input } from "@/components";
import { useProcesses } from "@/stores/ProcessStore";

export const OverviewPage: React.FC = () => {
  const {
    processSnapshot,
    supervisedInstances,
    closeHistory,
    scanning,
    scanProcesses,
    focusInstance,
    minimizeInstance,
    restoreInstance,
    closeInstance,
    closeAllInstances,
  } = useProcesses();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const instances = useMemo(() => {
    const q = query.trim().toLowerCase();
    return supervisedInstances.filter((inst) => {
      if (statusFilter === "minimized" && !inst.isMinimized) return false;
      if (statusFilter === "visible" && (inst.isMinimized || !inst.hasWindow)) return false;
      if (!q) return true;
      return (
        String(inst.pid).includes(q) ||
        (inst.windowTitle ?? "").toLowerCase().includes(q) ||
        (inst.accountUsername ?? "").toLowerCase().includes(q) ||
        (inst.gameName ?? "").toLowerCase().includes(q)
      );
    });
  }, [supervisedInstances, query, statusFilter]);

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Process Manager 2.0"
          subtitle="Supervisión centralizada (escaneo único) con verificación de identidad PID + tiempo de inicio + ruta."
          action={
            <div className="dx-inline-actions">
              <Button
                size="sm"
                variant="secondary"
                loading={scanning}
                leftIcon={<RefreshCw size={14} />}
                onClick={() => scanProcesses(false)}
              >
                Escanear ahora
              </Button>
              {supervisedInstances.length > 0 && (
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Power size={14} />}
                  onClick={() => closeAllInstances(false)}
                >
                  Cerrar todas ({supervisedInstances.length})
                </Button>
              )}
            </div>
          }
        />
        <CardBody>
          <div className="dx-kpi-row">
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">Procesos Roblox</span>
              <strong>{processSnapshot?.totalInstances ?? 0}</strong>
            </div>
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">RAM total Roblox</span>
              <strong>{(processSnapshot?.totalMemoryMb ?? 0).toFixed(1)} MB</strong>
            </div>
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">CPU total Roblox</span>
              <strong>{(processSnapshot?.totalCpuPercent ?? 0).toFixed(1)}%</strong>
            </div>
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">Duración último escaneo</span>
              <strong>{processSnapshot?.scanDurationMs ?? 0} ms</strong>
            </div>
          </div>

          <div className="dx-toolbar" style={{ marginTop: 14 }}>
            <Input
              placeholder="Filtrar por PID, ventana, cuenta o juego..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leftIcon={<Search size={14} />}
            />
            <select
              className="dx-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">Todas las ventanas</option>
              <option value="visible">Solo visibles</option>
              <option value="minimized">Solo minimizadas</option>
            </select>
          </div>
        </CardBody>
      </Card>

      {instances.length === 0 ? (
        <EmptyState
          icon={<Activity size={28} />}
          title="No hay procesos de Roblox activos"
          description="Cuando abras Roblox mediante Open Roblox o de forma manual, aparecerá aquí con controles Win32 seguros."
        />
      ) : (
        <Card>
          <CardBody>
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>PID</th>
                    <th>Ventana / Experiencia</th>
                    <th>RAM</th>
                    <th>CPU</th>
                    <th>Estado</th>
                    <th>Controles Win32</th>
                  </tr>
                </thead>
                <tbody>
                  {instances.map((inst) => (
                    <tr key={`${inst.pid}-${inst.startTimeSecs}`}>
                      <td>
                        <code>{inst.pid}</code>
                      </td>
                      <td>
                        <strong>{inst.windowTitle || inst.gameName || "RobloxPlayerBeta"}</strong>
                        {inst.accountUsername && (
                          <div className="dx-muted-text" style={{ fontSize: 12 }}>
                            Perfil: @{inst.accountUsername}
                          </div>
                        )}
                      </td>
                      <td>{inst.memoryMb.toFixed(1)} MB</td>
                      <td>{inst.cpuPercent.toFixed(1)}%</td>
                      <td>
                        <Badge variant={inst.isMinimized ? "warning" : "success"} dot>
                          {inst.isMinimized ? "Minimizada" : inst.hasWindow ? "Activa" : "Sin ventana"}
                        </Badge>
                      </td>
                      <td>
                        <div className="dx-inline-actions">
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Eye size={13} />}
                            onClick={() => focusInstance(inst.pid, inst.startTimeSecs)}
                          >
                            Enfocar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<Minimize2 size={13} />}
                            onClick={() => minimizeInstance(inst.pid, inst.startTimeSecs)}
                          >
                            Minimizar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<Maximize2 size={13} />}
                            onClick={() => restoreInstance(inst.pid, inst.startTimeSecs)}
                          >
                            Restaurar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<XCircle size={13} />}
                            onClick={() => closeInstance(inst.pid, inst.startTimeSecs, false)}
                          >
                            Cerrar
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            leftIcon={<ShieldAlert size={13} />}
                            onClick={() => closeInstance(inst.pid, inst.startTimeSecs, true)}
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
          </CardBody>
        </Card>
      )}

      {closeHistory.length > 0 && (
        <Card>
          <CardHeader
            title="Historial de cierres de esta sesión"
            subtitle="Registro verificado de cierres ordenados y forzados."
          />
          <CardBody>
            <div className="dx-details-list">
              {closeHistory.map((item, idx) => (
                <div key={`${item.pid}-${idx}`} className="dx-inline-actions">
                  <Badge variant={item.closed ? "success" : "warning"}>{item.method}</Badge>
                  <span>
                    PID <code>{item.pid}</code> — {item.message}
                  </span>
                  <span className="dx-muted-text" style={{ marginLeft: "auto", fontSize: 12 }}>
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
};
