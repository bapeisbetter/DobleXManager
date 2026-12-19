import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type { GridLayoutOptions, MonitorInfo, WorkspaceProfile } from "@/types/backend";
import { useNotifications } from "./NotificationStore";

interface WorkspaceContextValue {
  monitors: MonitorInfo[];
  workspaceProfiles: WorkspaceProfile[];
  refreshWorkspace: () => Promise<void>;
  applyGridLayout: (options: GridLayoutOptions) => Promise<number>;
  restorePreviousLayout: () => Promise<number>;
  createWorkspaceProfile: (params: {
    name: string;
    description?: string | null;
    expectedWindows: number;
    layoutMode: string;
    cols?: number | null;
    rows?: number | null;
    monitorIndex?: number | null;
    spanAllMonitors: boolean;
    gap: number;
    margin: number;
  }) => Promise<WorkspaceProfile>;
  deleteWorkspaceProfile: (id: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushNotification } = useNotifications();
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [workspaceProfiles, setWorkspaceProfiles] = useState<WorkspaceProfile[]>([]);

  const refreshWorkspace = useCallback(async () => {
    const [mons, profiles] = await Promise.all([
      api.getMonitors(),
      api.listWorkspaceProfiles(),
    ]);
    setMonitors(mons);
    setWorkspaceProfiles(profiles);
  }, []);

  const applyGridLayout = useCallback(
    async (options: GridLayoutOptions) => {
      const moved = await api.applyInstancesGridLayout(options);
      pushNotification(
        moved > 0 ? "success" : "info",
        "Acomodo Win32 aplicado",
        moved > 0
          ? `${moved} ventana(s) reorganizada(s).`
          : "No se encontraron ventanas de Roblox activas para reorganizar.",
      );
      return moved;
    },
    [pushNotification],
  );

  const restorePreviousLayout = useCallback(async () => {
    const restored = await api.restorePreviousWindowLayout();
    pushNotification(
      restored > 0 ? "success" : "info",
      "Restauración de ventanas",
      restored > 0
        ? `${restored} ventana(s) restaurada(s) a su posición anterior.`
        : "No hay posiciones previas guardadas.",
    );
    return restored;
  }, [pushNotification]);

  const createWorkspaceProfile = useCallback(
    async (params: Parameters<WorkspaceContextValue["createWorkspaceProfile"]>[0]) => {
      const prof = await api.createWorkspaceProfile(params);
      await refreshWorkspace();
      pushNotification("success", "Perfil de workspace guardado", prof.name);
      return prof;
    },
    [pushNotification, refreshWorkspace],
  );

  const deleteWorkspaceProfile = useCallback(
    async (id: string) => {
      await api.deleteWorkspaceProfile(id);
      await refreshWorkspace();
      pushNotification("info", "Perfil eliminado", "Workspace actualizado.");
    },
    [pushNotification, refreshWorkspace],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      monitors,
      workspaceProfiles,
      refreshWorkspace,
      applyGridLayout,
      restorePreviousLayout,
      createWorkspaceProfile,
      deleteWorkspaceProfile,
    }),
    [
      monitors,
      workspaceProfiles,
      refreshWorkspace,
      applyGridLayout,
      restorePreviousLayout,
      createWorkspaceProfile,
      deleteWorkspaceProfile,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace debe usarse dentro de WorkspaceProvider");
  return ctx;
}
