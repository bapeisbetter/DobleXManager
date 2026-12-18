import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  ActivityLevel,
  ActivityLogEntry,
  AppPreference,
  BackendMode,
  DashboardSummary,
  ProcessSnapshot,
  SystemInfo,
} from "@/types/backend";

export const TAURI_EVENTS = {
  ACTIVITY_LOGGED: "activity://logged",
  PROCESS_SNAPSHOT: "process://snapshot-updated",
} as const;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getBackendMode(): BackendMode {
  return isTauriRuntime() ? "tauri" : "standalone";
}

function buildStandaloneSummary(): DashboardSummary {
  const now = new Date().toISOString();
  return {
    counts: {
      accounts: 0,
      groups: 0,
      games: 0,
      privateServers: 0,
      activityLogs: 0,
    },
    processSnapshot: {
      scannedAt: now,
      totalInstances: 0,
      totalMemoryMb: 0,
      processes: [],
    },
    recentActivity: [],
    backendStatus: "standalone",
    databaseReady: false,
  };
}

function buildStandaloneSystemInfo(): SystemInfo {
  return {
    appName: "Doble X Manager",
    appVersion: "0.1.0",
    phase: "Fase 1 — Fundación",
    os: "web-preview",
    arch: "unknown",
    startedAt: new Date().toISOString(),
    databaseReady: false,
    databaseSchemaVersion: 1,
    databasePath: "No disponible fuera del entorno Tauri",
  };
}

function buildStandaloneDefaultPrefs(): AppPreference[] {
  const now = new Date().toISOString();
  return [
    { key: "auto_scan_processes", value: "true", updatedAt: now },
    { key: "confirm_on_close", value: "true", updatedAt: now },
    { key: "log_retention_limit", value: "250", updatedAt: now },
    { key: "process_poll_interval_ms", value: "5000", updatedAt: now },
  ];
}

export function extractErrorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    const record = err as Record<string, unknown>;
    if (typeof record.message === "string") return record.message;
  }
  return "Ocurrió un error inesperado al comunicarse con el backend.";
}

export const backendService = {
  async getSystemInfo(): Promise<SystemInfo> {
    if (!isTauriRuntime()) {
      return buildStandaloneSystemInfo();
    }
    return invoke<SystemInfo>("get_system_info");
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    if (!isTauriRuntime()) {
      return buildStandaloneSummary();
    }
    return invoke<DashboardSummary>("get_dashboard_summary");
  },

  async scanRobloxProcesses(silent = false): Promise<ProcessSnapshot> {
    if (!isTauriRuntime()) {
      return {
        scannedAt: new Date().toISOString(),
        totalInstances: 0,
        totalMemoryMb: 0,
        processes: [],
      };
    }
    return invoke<ProcessSnapshot>("scan_roblox_processes", { silent });
  },

  async getActivityLogs(level?: ActivityLevel, limit = 100): Promise<ActivityLogEntry[]> {
    if (!isTauriRuntime()) {
      return [];
    }
    return invoke<ActivityLogEntry[]>("get_activity_logs", {
      level: level ?? null,
      limit,
    });
  },

  async clearActivityLogs(): Promise<number> {
    if (!isTauriRuntime()) {
      return 0;
    }
    return invoke<number>("clear_activity_logs");
  },

  async getAppPreferences(): Promise<AppPreference[]> {
    if (!isTauriRuntime()) {
      return buildStandaloneDefaultPrefs();
    }
    return invoke<AppPreference[]>("get_app_preferences");
  },

  async updateAppPreference(key: string, value: string): Promise<AppPreference> {
    if (!isTauriRuntime()) {
      return {
        key,
        value,
        updatedAt: new Date().toISOString(),
      };
    }
    return invoke<AppPreference>("update_app_preference", { key, value });
  },

  async onActivityLogged(
    callback: (entry: ActivityLogEntry) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) {
      return () => {};
    }
    return listen<{ entry: ActivityLogEntry }>(TAURI_EVENTS.ACTIVITY_LOGGED, (event) => {
      if (event.payload?.entry) {
        callback(event.payload.entry);
      }
    });
  },

  async onProcessSnapshot(
    callback: (snapshot: ProcessSnapshot) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) {
      return () => {};
    }
    return listen<{ snapshot: ProcessSnapshot }>(
      TAURI_EVENTS.PROCESS_SNAPSHOT,
      (event) => {
        if (event.payload?.snapshot) {
          callback(event.payload.snapshot);
        }
      }
    );
  },
};
