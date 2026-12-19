import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type { ActivityLogEntry } from "@/types/backend";
import { useNotifications } from "./NotificationStore";

interface LogsContextValue {
  logs: ActivityLogEntry[];
  logsLoading: boolean;
  logLevelFilter: string;
  setLogLevelFilter: (level: string) => void;
  refreshLogs: (level?: string) => Promise<void>;
  clearLogs: () => Promise<void>;
  appendLog: (entry: ActivityLogEntry) => void;
}

const LogsContext = createContext<LogsContextValue | null>(null);

export const LogsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushNotification } = useNotifications();
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logLevelFilter, setLogLevelFilter] = useState("all");

  const refreshLogs = useCallback(
    async (level?: string) => {
      setLogsLoading(true);
      try {
        const target = level ?? logLevelFilter;
        const list = await api.getActivityLogs(target, 250);
        setLogs(list);
      } finally {
        setLogsLoading(false);
      }
    },
    [logLevelFilter],
  );

  const clearLogs = useCallback(async () => {
    const removed = await api.clearActivityLogs();
    await refreshLogs();
    pushNotification("info", "Logs limpiados", `Se eliminaron ${removed} registros.`);
  }, [pushNotification, refreshLogs]);

  const appendLog = useCallback((entry: ActivityLogEntry) => {
    setLogs((prev) => {
      if (prev.some((item) => item.id === entry.id)) return prev;
      return [entry, ...prev].slice(0, 300);
    });
  }, []);

  const value = useMemo(
    () => ({
      logs,
      logsLoading,
      logLevelFilter,
      setLogLevelFilter,
      refreshLogs,
      clearLogs,
      appendLog,
    }),
    [logs, logsLoading, logLevelFilter, refreshLogs, clearLogs, appendLog],
  );

  return <LogsContext.Provider value={value}>{children}</LogsContext.Provider>;
};

export function useLogs(): LogsContextValue {
  const ctx = useContext(LogsContext);
  if (!ctx) throw new Error("useLogs debe usarse dentro de LogsProvider");
  return ctx;
}
