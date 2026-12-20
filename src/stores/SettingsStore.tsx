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
  theme: "dark" | "light";
  accentColor: string;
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

  const theme = (getPref("theme", "dark") === "light" ? "light" : "dark") as "dark" | "light";
  const accentColor = getPref("accent_color", "#7C3AED");

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.density = density;
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.setProperty("--accent-primary", accentColor);
    }
  }, [density, theme, accentColor]);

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
      pushNotification("success", "Respaldo creado", `Base de datos guardada en ${path}`);
      return path;
    } catch (err) {
      pushNotification("error", "Error al crear respaldo", String(err));
      return null;
    }
  }, [pushNotification]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      preferences,
      getPref,
      autoScanEnabled: getPref("auto_scan_enabled", "true") !== "false",
      pollIntervalMs: Number(getPref("poll_interval_ms", "3000")) || 3000,
      idleIntervalMs: Number(getPref("idle_interval_ms", "8000")) || 8000,
      pauseWhenMinimized: getPref("pause_when_minimized", "true") !== "false",
      historyLimit: Number(getPref("history_limit", "120")) || 120,
      confirmOnClose: getPref("confirm_on_close", "true") !== "false",
      notificationsEnabled: getPref("notifications_enabled", "true") !== "false",
      density,
      theme,
      accentColor,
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
      theme,
      accentColor,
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
  if (!ctx) {
    throw new Error("useSettings debe utilizarse dentro de SettingsProvider");
  }
  return ctx;
}
