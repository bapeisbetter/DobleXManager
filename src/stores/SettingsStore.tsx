import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type { AppPreference } from "@/types/backend";
import { useNotifications } from "./NotificationStore";

interface SettingsContextValue {
  preferences: AppPreference[];
  getPref: (key: string, fallback: string) => string;
  autoScanEnabled: boolean;
  pollIntervalMs: number;
  idleIntervalMs: number;
  pauseWhenMinimized: boolean;
  historyLimit: number;
  confirmOnClose: boolean;
  notificationsEnabled: boolean;
  density: "comfortable" | "compact";
  refreshPreferences: () => Promise<void>;
  setPreferenceFromEvent: (pref: AppPreference) => void;
  updatePreference: (key: string, value: string) => Promise<void>;
  resetPreferences: () => Promise<void>;
  createBackup: () => Promise<string | null>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushNotification } = useNotifications();
  const [preferences, setPreferences] = useState<AppPreference[]>([]);

  const getPref = useCallback(
    (key: string, fallback: string) => {
      return preferences.find((p) => p.key === key)?.value ?? fallback;
    },
    [preferences],
  );

  const density = (getPref("density", "comfortable") === "compact"
    ? "compact"
    : "comfortable") as "comfortable" | "compact";

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.density = density;
    }
  }, [density]);

  const refreshPreferences = useCallback(async () => {
    const list = await api.getAppPreferences();
    setPreferences(list);
  }, []);

  const setPreferenceFromEvent = useCallback((pref: AppPreference) => {
    setPreferences((prev) => {
      const idx = prev.findIndex((p) => p.key === pref.key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = pref;
        return next;
      }
      return [...prev, pref];
    });
  }, []);

  const updatePreference = useCallback(
    async (key: string, value: string) => {
      const updated = await api.updateAppPreference(key, value);
      setPreferenceFromEvent(updated);
      pushNotification("success", "Preferencia guardada", `${key} = ${value}`);
    },
    [pushNotification, setPreferenceFromEvent],
  );

  const resetPreferences = useCallback(async () => {
    const list = await api.resetAppPreferences();
    setPreferences(list);
    pushNotification("info", "Configuración restaurada", "Se aplicaron los valores por defecto.");
  }, [pushNotification]);

  const createBackup = useCallback(async () => {
    try {
      const path = await api.createDatabaseBackup();
      pushNotification("success", "Respaldo SQLite creado", path);
      return path;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushNotification("error", "Error al respaldar base de datos", msg);
      return null;
    }
  }, [pushNotification]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      preferences,
      getPref,
      autoScanEnabled: getPref("auto_scan_processes", "true") !== "false",
      pollIntervalMs: Math.max(1000, Number(getPref("process_poll_interval_ms", "3000")) || 3000),
      idleIntervalMs: Math.max(3000, Number(getPref("process_idle_interval_ms", "12000")) || 12000),
      pauseWhenMinimized: getPref("pause_when_minimized", "true") !== "false",
      historyLimit: Math.max(30, Number(getPref("metrics_history_limit", "120")) || 120),
      confirmOnClose: getPref("confirm_on_close", "true") !== "false",
      notificationsEnabled: getPref("notifications_enabled", "true") !== "false",
      density,
      refreshPreferences,
      setPreferenceFromEvent,
      updatePreference,
      resetPreferences,
      createBackup,
    }),
    [
      preferences,
      getPref,
      density,
      refreshPreferences,
      setPreferenceFromEvent,
      updatePreference,
      resetPreferences,
      createBackup,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings debe usarse dentro de SettingsProvider");
  return ctx;
}
