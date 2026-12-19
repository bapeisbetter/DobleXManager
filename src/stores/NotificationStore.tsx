import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { NotificationItem } from "@/types/backend";

interface NotificationContextValue {
  notifications: NotificationItem[];
  pushNotification: (
    type: NotificationItem["type"],
    title: string,
    message?: string,
  ) => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const DEDUP_WINDOW_MS = 4000;
const AUTO_DISMISS_MS = 4800;

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const recentKeysRef = useRef<Map<string, number>>(new Map());

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const pushNotification = useCallback(
    (type: NotificationItem["type"], title: string, message?: string) => {
      const now = Date.now();
      const dedupKey = `${type}:${title}:${message ?? ""}`;
      const lastSeen = recentKeysRef.current.get(dedupKey);
      if (lastSeen && now - lastSeen < DEDUP_WINDOW_MS) {
        return;
      }
      recentKeysRef.current.set(dedupKey, now);

      const id = `notif-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const entry: NotificationItem = { id, type, title, message, createdAt: now };
      setNotifications((prev) => [entry, ...prev].slice(0, 5));

      window.setTimeout(() => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
      }, AUTO_DISMISS_MS);
    },
    [],
  );

  const value = useMemo(
    () => ({ notifications, pushNotification, dismissNotification, clearNotifications }),
    [notifications, pushNotification, dismissNotification, clearNotifications],
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications debe usarse dentro de NotificationProvider");
  return ctx;
}
