import React, { useMemo, useState } from "react";
import {
  AppWindow,
  Grid2x2,
  Monitor,
  Power,
  RefreshCw,
  RotateCw,
  SquareX,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dropdown,
  EmptyState,
  Input,
  Modal,
} from "@/components";
import { useAppStore } from "@/hooks/useAppStore";
import { backendService, extractErrorMessage } from "@/services/tauriClient";

function formatUptime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export const OverviewPage: React.FC = () => {
  const {
    supervisedInstances,
    monitors,
    isScanning,
    triggerProcessScan,
    refreshInstances,
    setActiveSection,
    pushNotification,
  } = useAppStore();

  const [busyPid, setBusyPid] = useState<number | null>(null);
  const [isApplyingGrid, setIsApplyingGrid] = useState(false);
  const [closeAllModalOpen, setCloseAllModalOpen] = useState(false);
  const [isClosingAll, setIsClosingAll] = useState(false);

  // Grid layout controls
  const [selectedMonitor, setSelectedMonitor] = useState<string>("0");
  const [spanAllMonitors, setSpanAllMonitors] = useState(false);
  const [gridCols, setGridCols] = useState<string>("");
  const [gridRows, setGridRows] = useState<string>("");

  const monitorOptions = useMemo(() => {
    if (monitors.length === 0) {
      return [{ value: "0", label: "Monitor principal (automático)" }];
    }
    return monitors.map((m) => ({
      value: String(m.index),
      label: `Monitor ${m.index + 1}${m.isPrimary ? " (Principal)" : ""} · ${
        m.workArea.right - m.workArea.left
      }x${m.workArea.bottom - m.workArea.top}`,
    }));
  }, [monitors]);

  const handleFocus = async (pid: number) => {
    setBusyPid(pid);
    try {
      const ok = await backendService.focusInstance(pid);
      if (!ok) {
        pushNotification({
          type: "warning",
          title: `PID ${pid}`,
          message: "No se encontró una ventana visible para enfocar.",
        });
      }
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al enfocar ventana",
        message: extractErrorMessage(err),
      });
    } finally {
      setBusyPid(null);
    }
  };

  const handleRelaunch = async (pid: number) => {
    setBusyPid(pid);
    try {
      const res = await backendService.relaunchInstance(pid);
      await refreshInstances();
      pushNotification({
        type: res.success ? "success" : "error",
        title: res.success ? "Instancia relanzada" : "Error al relanzar",
        message: res.message,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al relanzar instancia",
        message: extractErrorMessage(err),
      });
    } finally {
      setBusyPid(null);
    }
  };

  const handleClose = async (pid: number) => {
    setBusyPid(pid);
    try {
      await backendService.closeInstance(pid);
      await refreshInstances();
      pushNotification({
        type: "info",
        title: "Instancia cerrada",
        message: `Se solicitó el cierre del proceso PID ${pid}.`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al cerrar instancia",
        message: extractErrorMessage(err),
      });
    } finally {
      setBusyPid(null);
    }
  };

  const handleCloseAll = async () => {
    setIsClosingAll(true);
    try {
      const closed = await backendService.closeAllInstances();
      setCloseAllModalOpen(false);
      await refreshInstances();
      pushNotification({
        type: "success",
        title: "Instancias cerradas",
        message: `Se cerraron ${closed} proceso(s) de Roblox.`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al cerrar todas las instancias",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsClosingAll(false);
    }
  };

  const handleApplyGrid = async () => {
    setIsApplyingGrid(true);
    try {
      const colsNum = Number.parseInt(gridCols.trim(), 10);
      const rowsNum = Number.parseInt(gridRows.trim(), 10);
      const arranged = await backendService.applyInstancesGridLayout({
        cols: Number.isFinite(colsNum) && colsNum > 0 ? colsNum : null,
        rows: Number.isFinite(rowsNum) && rowsNum > 0 ? rowsNum : null,
        gap: 4,
        margin: 0,
        monitorIndex: spanAllMonitors ? null : Number.parseInt(selectedMonitor, 10) || 0,
        spanAllMonitors,
      });
      pushNotification({
        type: "success",
        title: "Grid Win32 aplicado",
        message: `Se acomodaron ${arranged} ventana(s) de Roblox.`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al organizar ventanas",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsApplyingGrid(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader
          title="Acomodo automático en cuadrícula (Win32 Grid)"
          subtitle="Organiza todas las ventanas activas de Roblox sin bordes superpuestos en uno o todos los monitores"
          action={
            <div className="dx-actions-row">
              <Button
                variant="secondary"
                size="sm"
                loading={isScanning}
                leftIcon={<RefreshCw size={14} />}
                onClick={() => void triggerProcessScan()}
              >
                Actualizar
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={supervisedInstances.length === 0}
                leftIcon={<Power size={14} />}
                onClick={() => setCloseAllModalOpen(true)}
              >
                Cerrar todas
              </Button>
            </div>
          }
        />
        <CardBody>
          <div className="dx-actions-row" style={{ alignItems: "flex-end" }}>
            <div style={{ minWidth: 260 }}>
              <span style={{ display: "block", fontSize: 12, marginBottom: 6, color: "var(--text-secondary)" }}>
                Monitor destino
              </span>
              <Dropdown
                ariaLabel="Monitor destino"
                options={monitorOptions}
                value={selectedMonitor}
                onChange={setSelectedMonitor}
                disabled={spanAllMonitors}
              />
            </div>

            <div style={{ width: 100 }}>
              <Input
                label="Columnas"
                type="number"
                min={1}
                placeholder="Auto"
                value={gridCols}
                onChange={(e) => setGridCols(e.target.value)}
              />
            </div>

            <div style={{ width: 100 }}>
              <Input
                label="Filas"
                type="number"
                min={1}
                placeholder="Auto"
                value={gridRows}
                onChange={(e) => setGridRows(e.target.value)}
              />
            </div>

            <button
              type="button"
              className={`dx-chip-btn ${spanAllMonitors ? "dx-chip-btn--active" : ""}`.trim()}
              onClick={() => setSpanAllMonitors((prev) => !prev)}
            >
              <Monitor size={14} aria-hidden="true" />
              Distribuir en todos los monitores
            </button>

            <Button
              variant="primary"
              size="sm"
              loading={isApplyingGrid}
              disabled={supervisedInstances.length === 0 || isApplyingGrid}
              leftIcon={<Grid2x2 size={14} />}
              onClick={() => void handleApplyGrid()}
            >
              Aplicar Grid
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Instancias activas de Roblox"
          subtitle={`${supervisedInstances.length} proceso(s) detectado(s) en tiempo real`}
        />
        <CardBody>
          {supervisedInstances.length === 0 ? (
            <EmptyState
              icon={<Monitor size={22} />}
              title="Sin instancias activas"
              description="Lanza una o más cuentas desde Open Roblox para supervisar RAM, CPU, tiempo activo y controlar ventanas desde aquí."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setActiveSection("open-roblox")}
                >
                  Ir a Open Roblox
                </Button>
              }
            />
          ) : (
            <div className="dx-table-scroll">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>PID</th>
                    <th>Cuenta</th>
                    <th>Experiencia / Servidor</th>
                    <th>RAM</th>
                    <th>CPU</th>
                    <th>Uptime</th>
                    <th>Ventana</th>
                    <th>Controles</th>
                  </tr>
                </thead>
                <tbody>
                  {supervisedInstances.map((inst) => (
                    <tr key={inst.pid}>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{inst.pid}</td>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                          {inst.accountUsername ?? "Proceso externo"}
                        </div>
                        <Badge variant={inst.managed ? "accent" : "neutral"}>
                          {inst.managed ? "Supervisada" : "Externa"}
                        </Badge>
                      </td>
                      <td>
                        <div>{inst.gameName ?? (inst.placeId ? `Place ${inst.placeId}` : "—")}</div>
                        {inst.privateServerName && (
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            VIP: {inst.privateServerName}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>
                        {inst.memoryMb.toFixed(1)} MB
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>
                        {inst.cpuPercent.toFixed(1)}%
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>
                        {formatUptime(inst.runTimeSecs)}
                      </td>
                      <td>
                        <Badge variant={inst.hasWindow ? "success" : "warning"} dot>
                          {inst.hasWindow ? "HWND listo" : "Cargando"}
                        </Badge>
                      </td>
                      <td>
                        <div className="dx-actions-row">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!inst.hasWindow || busyPid === inst.pid}
                            leftIcon={<AppWindow size={13} />}
                            onClick={() => void handleFocus(inst.pid)}
                          >
                            Enfocar
                          </Button>
                          {inst.managed && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busyPid === inst.pid}
                              leftIcon={<RotateCw size={13} />}
                              onClick={() => void handleRelaunch(inst.pid)}
                            >
                              Relanzar
                            </Button>
                          )}
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busyPid === inst.pid}
                            leftIcon={<SquareX size={13} />}
                            onClick={() => void handleClose(inst.pid)}
                          >
                            Cerrar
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
        open={closeAllModalOpen}
        onClose={() => setCloseAllModalOpen(false)}
        title="Cerrar todas las instancias de Roblox"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCloseAllModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={isClosingAll}
              onClick={() => void handleCloseAll()}
            >
              Cerrar todas ({supervisedInstances.length})
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Se solicitará el cierre de los <strong>{supervisedInstances.length}</strong> proceso(s)
          activos de RobloxPlayerBeta.exe.
        </p>
      </Modal>
    </>
  );
};
