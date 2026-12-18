import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { backendService, extractErrorMessage, getBackendMode } from "@/services/tauriClient";
import type {
  ActivityLevel,
  ActivityLogEntry,
  AppPreference,
  BackendMode,
  DashboardSummary,
  NotificationItem,
  SystemInfo,
} from "@/types/backend";
import type { NavSectionId } from "@/types/navigation";

export interface AppStoreContextValue {
  activeSection: NavSectionId;
  setActiveSection: (section: NavSectionId) => void;
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  backendMode: BackendMode;
  systemInfo: SystemInfo | null;
  dashboardSummary: DashboardSummary | null;
  logs: ActivityLogEntry[];
  activeLogLevel: ActivityLevel | undefined;
  preferences: AppPreference[];
  isInitializing: boolean;
  isScanning: boolean;
  lastError: string | null;
  notifications: NotificationItem[];
  pushNotification: (item: Omit<NotificationItem, "id">) => void;
  dismissNotification: (id: string) => void;
  retryBootstrap: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  triggerProcessScan: () => Promise<void>;
  refreshLogs: (level?: ActivityLevel) => Promise<void>;
  clearLogs: () => Promise<void>;
  updatePreference: (key: string, value: string) => Promise<boolean>;
}

export const AppStoreContext = createContext<AppStoreContextValue | null>(null);

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeSection, setActiveSection] = useState<NavSectionId>("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [activeLogLevel, setActiveLogLevel] = useState<ActivityLevel | undefined>(undefined);
  const [preferences, setPreferences] = useState<AppPreference[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const backendMode = useMemo(() => getBackendMode(), []);
  const activeLogLevelRef = useRef<ActivityLevel | undefined>(undefined);
  const logsRequestIdRef = useRef(0);
  const retentionLimitRef = useRef<number>(250);
  const notificationTimersRef = useRef<Map<string, number>>(new Map());

  const prefMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const pref of preferences) {
      map[pref.key] = pref.value;
    }
    return map;
  }, [preferences]);

  const pollIntervalMs = useMemo(
    () => parsePositiveInt(prefMap.process_poll_interval_ms, 5000, 2000, 60000),
    [prefMap.process_poll_interval_ms]
  );

  const autoScanEnabled = (prefMap.auto_scan_processes ?? "true") === "true";

  useEffect(() => {
    retentionLimitRef.current = parsePositiveInt(prefMap.log_retention_limit, 250, 50, 2000);
  }, [prefMap.log_retention_limit]);

  const dismissNotification = useCallback((id: string) => {
    const timer = notificationTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      notificationTimersRef.current.delete(id);
    }
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushNotification = useCallback(
    (item: Omit<NotificationItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setNotifications((prev) => {
        const next = [...prev, { ...item, id }];
        if (next.length > 4) {
          const evicted = next.slice(0, next.length - 4);
          for (const ev of evicted) {
            const t = notificationTimersRef.current.get(ev.id);
            if (t !== undefined) {
              window.clearTimeout(t);
              notificationTimersRef.current.delete(ev.id);
            }
          }
          return next.slice(-4);
        }
        return next;
      });
      const timerId = window.setTimeout(() => {
        notificationTimersRef.current.delete(id);
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 4200);
      notificationTimersRef.current.set(id, timerId);
    },
    []
  );

  useEffect(() => {
    const timers = notificationTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const loadBootstrap = useCallback(async () => {
    setIsInitializing(true);
    try {
      const [sys, summary, prefs, initialLogs] = await Promise.all([
        backendService.getSystemInfo(),
        backendService.getDashboardSummary(),
        backendService.getAppPreferences(),
        backendService.getActivityLogs(activeLogLevelRef.current, 150),
      ]);

      setSystemInfo(sys);
      setDashboardSummary(summary);
      setPreferences(prefs);
      setLogs(initialLogs);
      setLastError(null);
    } catch (err) {
      setLastError(extractErrorMessage(err));
    } finally {
      setIsInitializing(false);
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    try {
      const summary = await backendService.getDashboardSummary();
      setDashboardSummary((prev) => {
        if (summary.processSnapshot.scannedAt === "" && prev?.processSnapshot.scannedAt) {
          return {
            ...summary,
            processSnapshot: prev.processSnapshot,
          };
        }
        return summary;
      });
      setLastError(null);
    } catch (err) {
      const message = extractErrorMessage(err);
      setLastError(message);
      pushNotification({
        type: "error",
        title: "Error al actualizar Dashboard",
        message,
      });
    }
  }, [pushNotification]);

  const refreshLogs = useCallback(
    async (level?: ActivityLevel) => {
      const requestId = ++logsRequestIdRef.current;
      activeLogLevelRef.current = level;
      setActiveLogLevel(level);
      try {
        const entries = await backendService.getActivityLogs(level, 150);
        if (requestId !== logsRequestIdRef.current) return;
        setLogs(entries);
        setLastError(null);
      } catch (err) {
        if (requestId !== logsRequestIdRef.current) return;
        const message = extractErrorMessage(err);
        setLastError(message);
        pushNotification({
          type: "error",
          title: "Error al cargar registros",
          message,
        });
      }
    },
    [pushNotification]
  );

  const triggerProcessScan = useCallback(async () => {
    setIsScanning(true);
    try {
      const snapshot = await backendService.scanRobloxProcesses(false);
      setDashboardSummary((prev) =>
        prev
          ? {
              ...prev,
              processSnapshot: snapshot,
            }
          : prev
      );
      setLastError(null);
      pushNotification({
        type: "info",
        title: "Escaneo completado",
        message: `${snapshot.totalInstances} instancia(s) de Roblox detectada(s).`,
      });
    } catch (err) {
      const message = extractErrorMessage(err);
      setLastError(message);
      pushNotification({
        type: "error",
        title: "Error en escaneo de procesos",
        message,
      });
    } finally {
      setIsScanning(false);
    }
  }, [pushNotification]);

  const clearLogs = useCallback(async () => {
    try {
      const removed = await backendService.clearActivityLogs();
      await Promise.all([refreshLogs(activeLogLevelRef.current), refreshDashboard()]);
      pushNotification({
        type: "success",
        title: "Registros limpiados",
        message: `Se eliminaron ${removed} registro(s) previos.`,
      });
    } catch (err) {
      const message = extractErrorMessage(err);
      pushNotification({
        type: "error",
        title: "No se pudieron limpiar los registros",
        message,
      });
    }
  }, [pushNotification, refreshDashboard, refreshLogs]);

  const updatePreference = useCallback(
    async (key: string, value: string): Promise<boolean> => {
      try {
        const updated = await backendService.updateAppPreference(key, value);
        setPreferences((prev) => {
          const exists = prev.some((p) => p.key === updated.key);
          if (!exists) return [...prev, updated];
          return prev.map((p) => (p.key === updated.key ? updated : p));
        });
        pushNotification({
          type: "success",
          title: "Preferencia guardada",
          message: `Se actualizó ${key}.`,
        });
        return true;
      } catch (err) {
        const message = extractErrorMessage(err);
        pushNotification({
          type: "error",
          title: "Valor no válido",
          message,
        });
        return false;
      }
    },
    [pushNotification]
  );

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Real IPC listeners with unmount cancellation guard to prevent duplicate/leaked listeners
  useEffect(() => {
    let cancelled = false;
    let unlistenActivity: (() => void) | undefined;
    let unlistenProcess: (() => void) | undefined;

    void backendService
      .onActivityLogged((entry) => {
        const filter = activeLogLevelRef.current;
        if (!filter || entry.level === filter) {
          setLogs((prev) => {
            if (prev.some((existing) => existing.id === entry.id)) {
              return prev;
            }
            return [entry, ...prev].slice(0, 150);
          });
        }

        setDashboardSummary((prev) => {
          if (!prev) return prev;
          const alreadyInRecent = prev.recentActivity.some((item) => item.id === entry.id);
          if (alreadyInRecent) return prev;
          const boundedCount = Math.min(
            prev.counts.activityLogs + 1,
            retentionLimitRef.current
          );
          return {
            ...prev,
            counts: {
              ...prev.counts,
              activityLogs: boundedCount,
            },
            recentActivity: [entry, ...prev.recentActivity].slice(0, 8),
          };
        });
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlistenActivity = fn;
        }
      });

    void backendService
      .onProcessSnapshot((snapshot) => {
        setDashboardSummary((prev) =>
          prev
            ? {
                ...prev,
                processSnapshot: snapshot,
              }
            : prev
        );
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlistenProcess = fn;
        }
      });

    return () => {
      cancelled = true;
      unlistenActivity?.();
      unlistenProcess?.();
    };
  }, []);

  // Process polling interval driven by SQLite preferences (Tauri runtime only)
  useEffect(() => {
    if (backendMode !== "tauri" || !autoScanEnabled || isInitializing) {
      return;
    }

    let inFlight = false;
    const intervalId = window.setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      void backendService
        .scanRobloxProcesses(true)
        .catch(() => {
          // Silent background poll; explicit user actions surface notifications.
        })
        .finally(() => {
          inFlight = false;
        });
    }, pollIntervalMs);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [backendMode, autoScanEnabled, pollIntervalMs, isInitializing]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => !prev);
  }, []);

  const value = useMemo<AppStoreContextValue>(
    () => ({
      activeSection,
      setActiveSection,
      searchQuery,
      setSearchQuery,
      sidebarCollapsed,
      toggleSidebar,
      backendMode,
      systemInfo,
      dashboardSummary,
      logs,
      activeLogLevel,
      preferences,
      isInitializing,
      isScanning,
      lastError,
      notifications,
      pushNotification,
      dismissNotification,
      retryBootstrap: loadBootstrap,
      refreshDashboard,
      triggerProcessScan,
      refreshLogs,
      clearLogs,
      updatePreference,
    }),
    [
      activeSection,
      searchQuery,
      sidebarCollapsed,
      toggleSidebar,
      backendMode,
      systemInfo,
      dashboardSummary,
      logs,
      activeLogLevel,
      preferences,
      isInitializing,
      isScanning,
      lastError,
      notifications,
      pushNotification,
      dismissNotification,
      loadBootstrap,
      refreshDashboard,
      triggerProcessScan,
      refreshLogs,
      clearLogs,
      updatePreference,
    ]
  );

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
};
