import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as api from "@/services/tauriClient";
import type {
  AppSelfTelemetry,
  CloseHistoryEntry,
  CloseProcessResult,
  LauncherEnvironmentStatus,
  MetricsHistoryPoint,
  OfficialLaunchResult,
  ProcessSnapshot,
  SupervisedInstance,
} from "@/types/backend";
import type { NavSectionId } from "@/types/navigation";
import { useNotifications } from "./NotificationStore";
import { useSettings } from "./SettingsStore";

interface ProcessContextValue {
  processSnapshot: ProcessSnapshot | null;
  supervisedInstances: SupervisedInstance[];
  launcherStatus: LauncherEnvironmentStatus | null;
  selfTelemetry: AppSelfTelemetry | null;
  metricsHistory: MetricsHistoryPoint[];
  scanning: boolean;
  closeHistory: CloseHistoryEntry[];
  setSnapshotFromExternal: (
    snapshot: ProcessSnapshot,
    telemetry?: AppSelfTelemetry,
    history?: MetricsHistoryPoint[],
  ) => void;
  setTelemetryFromEvent: (telemetry: AppSelfTelemetry) => void;
  scanProcesses: (silent?: boolean) => Promise<ProcessSnapshot | null>;
  refreshSupervisedInstances: () => Promise<void>;
  refreshTelemetry: () => Promise<void>;
  clearHistory: () => Promise<void>;
  launchExperience: (params: {
    placeId: number;
    gameName?: string | null;
    privateServerId?: string | null;
    jobId?: string | null;
  }) => Promise<OfficialLaunchResult>;
  superviseProcess: (params: {
    pid: number;
    startTimeSecs: number;
    accountId?: string | null;
    accountUsername?: string | null;
    gameName?: string | null;
    placeId?: number | null;
  }) => Promise<void>;
  unsuperviseProcess: (instanceId: string) => Promise<void>;
  focusInstance: (pid: number, startTimeSecs?: number) => Promise<void>;
  minimizeInstance: (pid: number, startTimeSecs?: number) => Promise<void>;
  restoreInstance: (pid: number, startTimeSecs?: number) => Promise<void>;
  closeInstance: (
    pid: number,
    startTimeSecs?: number,
    force?: boolean,
  ) => Promise<CloseProcessResult>;
  closeAllInstances: (force?: boolean) => Promise<number>;
}

const ProcessContext = createContext<ProcessContextValue | null>(null);

const MONITOR_VISIBLE_SECTIONS: Set<NavSectionId> = new Set([
  "dashboard",
  "overview",
  "workspace",
  "performance",
]);

export const ProcessProvider: React.FC<{
  activeSection: NavSectionId;
  children: React.ReactNode;
}> = ({ activeSection, children }) => {
  const { pushNotification } = useNotifications();
  const { autoScanEnabled, pollIntervalMs, idleIntervalMs, pauseWhenMinimized } = useSettings();

  const [processSnapshot, setProcessSnapshot] = useState<ProcessSnapshot | null>(null);
  const [supervisedInstances, setSupervisedInstances] = useState<SupervisedInstance[]>([]);
  const [launcherStatus, setLauncherStatus] = useState<LauncherEnvironmentStatus | null>(null);
  const [selfTelemetry, setSelfTelemetry] = useState<AppSelfTelemetry | null>(null);
  const [metricsHistory, setMetricsHistory] = useState<MetricsHistoryPoint[]>([]);
  const [scanning, setScanning] = useState(false);
  const [closeHistory, setCloseHistory] = useState<CloseHistoryEntry[]>([]);
  const [docHidden, setDocHidden] = useState(
    typeof document !== "undefined" ? document.visibilityState === "hidden" : false,
  );
  const scanInFlightRef = useRef(false);

  const monitorVisible = MONITOR_VISIBLE_SECTIONS.has(activeSection) && !docHidden;

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVis = () => setDocHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    void api
      .updateMonitorContext({
        monitorVisible,
        appMinimized: docHidden,
      })
      .then((tel) => setSelfTelemetry(tel))
      .catch(() => {});
  }, [monitorVisible, docHidden]);

  const setSnapshotFromExternal = useCallback(
    (
      snapshot: ProcessSnapshot,
      telemetry?: AppSelfTelemetry,
      history?: MetricsHistoryPoint[],
    ) => {
      setProcessSnapshot(snapshot);
      if (telemetry) setSelfTelemetry(telemetry);
      if (history) setMetricsHistory(history);
    },
    [],
  );

  const setTelemetryFromEvent = useCallback((telemetry: AppSelfTelemetry) => {
    setSelfTelemetry(telemetry);
  }, []);

  const refreshSupervisedInstances = useCallback(async () => {
    const [instances, status] = await Promise.all([
      api.listSupervisedInstances(),
      api.getLauncherStatus(),
    ]);
    setSupervisedInstances(instances);
    setLauncherStatus(status);
  }, []);

  const refreshTelemetry = useCallback(async () => {
    const payload = await api.getAppTelemetry();
    setSelfTelemetry(payload.telemetry);
    setMetricsHistory(payload.history);
  }, []);

  // SINGLE centralized scan per cycle (zero duplicate sysinfo scans!)
  const scanProcesses = useCallback(
    async (silent = false): Promise<ProcessSnapshot | null> => {
      if (scanInFlightRef.current) return null;
      scanInFlightRef.current = true;
      if (!silent) setScanning(true);
      try {
        const snapshot = await api.scanRobloxProcesses(silent);
        setProcessSnapshot(snapshot);
        // Project metadata + telemetry from backend cache (no extra OS scan)
        const [instances, telemetryPayload] = await Promise.all([
          api.listSupervisedInstances(),
          api.getAppTelemetry(),
        ]);
        setSupervisedInstances(instances);
        setSelfTelemetry(telemetryPayload.telemetry);
        setMetricsHistory(telemetryPayload.history);
        if (!silent) {
          pushNotification(
            "info",
            "Escaneo completado",
            `${snapshot.totalInstances} proceso(s) detectado(s) en ${snapshot.scanDurationMs} ms.`,
          );
        }
        return snapshot;
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : String(err);
          pushNotification("error", "Error al escanear procesos", msg);
        }
        return null;
      } finally {
        scanInFlightRef.current = false;
        if (!silent) setScanning(false);
      }
    },
    [pushNotification],
  );

  // Adaptive polling loop
  useEffect(() => {
    if (!autoScanEnabled) return;
    if (docHidden && pauseWhenMinimized) return;

    const effectiveMs = monitorVisible ? pollIntervalMs : Math.max(pollIntervalMs, idleIntervalMs);
    const timer = window.setInterval(() => {
      void scanProcesses(true);
    }, effectiveMs);

    return () => window.clearInterval(timer);
  }, [
    autoScanEnabled,
    docHidden,
    pauseWhenMinimized,
    monitorVisible,
    pollIntervalMs,
    idleIntervalMs,
    scanProcesses,
  ]);

  const clearHistory = useCallback(async () => {
    await api.clearMetricsHistory();
    setMetricsHistory([]);
    pushNotification("info", "Historial limpiado", "Se reinició la serie de métricas en memoria.");
  }, [pushNotification]);

  const launchExperience = useCallback(
    async (params: {
      placeId: number;
      gameName?: string | null;
      privateServerId?: string | null;
      jobId?: string | null;
    }) => {
      const res = await api.launchRobloxExperience(params);
      pushNotification(
        res.success ? "success" : "error",
        res.success ? "Lanzamiento oficial solicitado" : "Error al lanzar Roblox",
        res.message,
      );
      return res;
    },
    [pushNotification],
  );

  const superviseProcess = useCallback(
    async (params: {
      pid: number;
      startTimeSecs: number;
      accountId?: string | null;
      accountUsername?: string | null;
      gameName?: string | null;
      placeId?: number | null;
    }) => {
      const list = await api.superviseProcess(params);
      setSupervisedInstances(list);
      pushNotification("success", "Proceso supervisado", `PID ${params.pid} vinculado.`);
    },
    [pushNotification],
  );

  const unsuperviseProcess = useCallback(
    async (instanceId: string) => {
      const list = await api.unsuperviseProcess(instanceId);
      setSupervisedInstances(list);
      pushNotification("info", "Supervisión retirada", "El proceso sigue activo sin supervisión.");
    },
    [pushNotification],
  );

  const focusInstance = useCallback(
    async (pid: number, startTimeSecs?: number) => {
      const ok = await api.focusInstance(pid, startTimeSecs);
      if (ok) {
        pushNotification("info", "Ventana enfocada", `PID ${pid} traído al frente.`);
      } else {
        pushNotification("warning", "Sin ventana enfocable", `No se encontró ventana activa para PID ${pid}.`);
      }
    },
    [pushNotification],
  );

  const minimizeInstance = useCallback(
    async (pid: number, startTimeSecs?: number) => {
      const ok = await api.minimizeInstance(pid, startTimeSecs);
      pushNotification(
        ok ? "info" : "warning",
        ok ? "Ventana minimizada" : "No se pudo minimizar",
        `PID ${pid}`,
      );
      await refreshSupervisedInstances();
    },
    [pushNotification, refreshSupervisedInstances],
  );

  const restoreInstance = useCallback(
    async (pid: number, startTimeSecs?: number) => {
      const ok = await api.restoreInstance(pid, startTimeSecs);
      pushNotification(
        ok ? "info" : "warning",
        ok ? "Ventana restaurada" : "No se pudo restaurar",
        `PID ${pid}`,
      );
      await refreshSupervisedInstances();
    },
    [pushNotification, refreshSupervisedInstances],
  );

  const closeInstance = useCallback(
    async (pid: number, startTimeSecs?: number, force = false) => {
      const res = await api.closeInstance(pid, startTimeSecs, force);
      setCloseHistory((prev) => [
        {
          pid: res.pid,
          method: res.method,
          closed: res.closed,
          message: res.message,
          timestamp: new Date().toISOString(),
        },
        ...prev.slice(0, 29),
      ]);
      pushNotification(
        res.closed ? "success" : "warning",
        res.closed ? `Proceso PID ${pid} cerrado` : `No se cerró PID ${pid}`,
        res.message,
      );
      await scanProcesses(true);
      return res;
    },
    [pushNotification, scanProcesses],
  );

  const closeAllInstances = useCallback(
    async (force = false) => {
      const closed = await api.closeAllInstances(force);
      pushNotification(
        "info",
        "Cierre masivo completado",
        `Se cerraron ${closed} proceso(s) (${force ? "forzado" : "ordenado"}).`,
      );
      await scanProcesses(true);
      return closed;
    },
    [pushNotification, scanProcesses],
  );

  const value = useMemo<ProcessContextValue>(
    () => ({
      processSnapshot,
      supervisedInstances,
      launcherStatus,
      selfTelemetry,
      metricsHistory,
      scanning,
      closeHistory,
      setSnapshotFromExternal,
      setTelemetryFromEvent,
      scanProcesses,
      refreshSupervisedInstances,
      refreshTelemetry,
      clearHistory,
      launchExperience,
      superviseProcess,
      unsuperviseProcess,
      focusInstance,
      minimizeInstance,
      restoreInstance,
      closeInstance,
      closeAllInstances,
    }),
    [
      processSnapshot,
      supervisedInstances,
      launcherStatus,
      selfTelemetry,
      metricsHistory,
      scanning,
      closeHistory,
      setSnapshotFromExternal,
      setTelemetryFromEvent,
      scanProcesses,
      refreshSupervisedInstances,
      refreshTelemetry,
      clearHistory,
      launchExperience,
      superviseProcess,
      unsuperviseProcess,
      focusInstance,
      minimizeInstance,
      restoreInstance,
      closeInstance,
      closeAllInstances,
    ],
  );

  return <ProcessContext.Provider value={value}>{children}</ProcessContext.Provider>;
};

export function useProcesses(): ProcessContextValue {
  const ctx = useContext(ProcessContext);
  if (!ctx) throw new Error("useProcesses debe usarse dentro de ProcessProvider");
  return ctx;
}
