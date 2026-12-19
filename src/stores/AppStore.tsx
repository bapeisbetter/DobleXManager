import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type { BackendMode, DashboardSummary, SystemInfo } from "@/types/backend";
import type { NavSectionId } from "@/types/navigation";
import { AccountsProvider, useAccounts } from "./AccountsStore";
import { GamesProvider, useGames } from "./GamesStore";
import { LogsProvider, useLogs } from "./LogsStore";
import { NotificationProvider, useNotifications } from "./NotificationStore";
import { ProcessProvider, useProcesses } from "./ProcessStore";
import { SettingsProvider, useSettings } from "./SettingsStore";
import { WorkspaceProvider, useWorkspace } from "./WorkspaceStore";

interface AppShellContextValue {
  activeSection: NavSectionId;
  setActiveSection: (section: NavSectionId) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  backendMode: BackendMode;
  systemInfo: SystemInfo | null;
  dashboardSummary: DashboardSummary | null;
  bootstrapping: boolean;
  lastError: string | null;
  retryBootstrap: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  pendingCloseInstances: number | null;
  dismissCloseConfirmation: () => void;
  confirmAppClose: (closeInstances: boolean) => Promise<void>;
}

const AppShellContext = createContext<AppShellContextValue | null>(null);

const AppShellCoordinator: React.FC<{
  activeSection: NavSectionId;
  setActiveSection: (s: NavSectionId) => void;
  children: React.ReactNode;
}> = ({ activeSection, setActiveSection, children }) => {
  const { refreshPreferences, setPreferenceFromEvent } = useSettings();
  const { refreshLogs, appendLog } = useLogs();
  const {
    setSnapshotFromExternal,
    setTelemetryFromEvent,
    refreshSupervisedInstances,
  } = useProcesses();
  const { refreshAccounts } = useAccounts();
  const { refreshGames } = useGames();
  const { refreshWorkspace } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [backendMode] = useState<BackendMode>(() => api.detectBackendMode());
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [lastError, setLastError] = useState<string | null>(null);
  const [pendingCloseInstances, setPendingCloseInstances] = useState<number | null>(null);

  const toggleSidebar = useCallback(() => setSidebarCollapsed((c) => !c), []);
  const dismissCloseConfirmation = useCallback(() => setPendingCloseInstances(null), []);

  const refreshDashboard = useCallback(async () => {
    const summary = await api.getDashboardSummary();
    setDashboardSummary(summary);
    setSnapshotFromExternal(
      summary.processSnapshot,
      summary.selfTelemetry,
      summary.metricsHistory,
    );
  }, [setSnapshotFromExternal]);

  // Single coordinated bootstrap (zero duplicate process scans!)
  const retryBootstrap = useCallback(async () => {
    setBootstrapping(true);
    setLastError(null);
    try {
      const [sys, summary] = await Promise.all([
        api.getSystemInfo(),
        api.getDashboardSummary(),
      ]);
      setSystemInfo(sys);
      setDashboardSummary(summary);
      setSnapshotFromExternal(
        summary.processSnapshot,
        summary.selfTelemetry,
        summary.metricsHistory,
      );

      await Promise.all([
        refreshPreferences(),
        refreshLogs("all"),
        refreshAccounts(),
        refreshGames(),
        refreshWorkspace(),
        refreshSupervisedInstances(),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(`No se pudo inicializar el backend: ${msg}`);
    } finally {
      setBootstrapping(false);
    }
  }, [
    setSnapshotFromExternal,
    refreshPreferences,
    refreshLogs,
    refreshAccounts,
    refreshGames,
    refreshWorkspace,
    refreshSupervisedInstances,
  ]);

  useEffect(() => {
    void retryBootstrap();
  }, [retryBootstrap]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void api
      .subscribeToBackendEvents({
        onProcessUpdated: (snapshot) => {
          setSnapshotFromExternal(snapshot);
          setDashboardSummary((prev) =>
            prev ? { ...prev, processSnapshot: snapshot } : prev,
          );
        },
        onActivityLogged: (entry) => {
          appendLog(entry);
          setDashboardSummary((prev) =>
            prev
              ? {
                  ...prev,
                  recentActivity: [entry, ...prev.recentActivity].slice(0, 8),
                }
              : prev,
          );
        },
        onPreferenceUpdated: (pref) => {
          setPreferenceFromEvent(pref);
        },
        onTelemetryUpdated: (telemetry) => {
          setTelemetryFromEvent(telemetry);
          setDashboardSummary((prev) =>
            prev ? { ...prev, selfTelemetry: telemetry } : prev,
          );
        },
        onCloseConfirmationRequested: (payload) => {
          setPendingCloseInstances(payload.activeInstances);
        },
      })
      .then((unlisten) => {
        cleanup = unlisten;
      });

    return () => {
      cleanup?.();
    };
  }, [appendLog, setPreferenceFromEvent, setSnapshotFromExternal, setTelemetryFromEvent]);

  const confirmAppClose = useCallback(async (closeInstances: boolean) => {
    setPendingCloseInstances(null);
    await api.confirmAppClose(closeInstances);
  }, []);

  const value = useMemo<AppShellContextValue>(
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
      bootstrapping,
      lastError,
      retryBootstrap,
      refreshDashboard,
      pendingCloseInstances,
      dismissCloseConfirmation,
      confirmAppClose,
    }),
    [
      activeSection,
      setActiveSection,
      searchQuery,
      sidebarCollapsed,
      toggleSidebar,
      backendMode,
      systemInfo,
      dashboardSummary,
      bootstrapping,
      lastError,
      retryBootstrap,
      refreshDashboard,
      pendingCloseInstances,
      dismissCloseConfirmation,
      confirmAppClose,
    ],
  );

  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>;
};

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeSection, setActiveSection] = useState<NavSectionId>("dashboard");

  return (
    <NotificationProvider>
      <SettingsProvider>
        <LogsProvider>
          <ProcessProvider activeSection={activeSection}>
            <AccountsProvider>
              <GamesProvider>
                <WorkspaceProvider>
                  <AppShellCoordinator
                    activeSection={activeSection}
                    setActiveSection={setActiveSection}
                  >
                    {children}
                  </AppShellCoordinator>
                </WorkspaceProvider>
              </GamesProvider>
            </AccountsProvider>
          </ProcessProvider>
        </LogsProvider>
      </SettingsProvider>
    </NotificationProvider>
  );
};

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) throw new Error("useAppShell debe usarse dentro de AppStoreProvider");
  return ctx;
}

export function useAppStore() {
  const shell = useAppShell();
  const notifications = useNotifications();
  const settings = useSettings();
  const logs = useLogs();
  const processes = useProcesses();
  const accounts = useAccounts();
  const games = useGames();
  const workspace = useWorkspace();

  return {
    ...shell,
    ...notifications,
    ...settings,
    ...logs,
    ...processes,
    ...accounts,
    ...games,
    ...workspace,
  };
}
