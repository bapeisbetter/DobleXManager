import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AccountGroup,
  AccountLoginResultEvent,
  AccountRecord,
  ActivityLevel,
  ActivityLogEntry,
  AppPreference,
  BackendMode,
  CloseConfirmationEvent,
  DashboardSummary,
  GameRecord,
  GridLayoutOptions,
  LaunchAccountResult,
  MonitorInfo,
  MultiInstanceStatus,
  PrivateServerRecord,
  ProcessSnapshot,
  RobloxGameDetails,
  RobloxGameSearchItem,
  RobloxPresence,
  RobloxServerPage,
  SupervisedInstance,
  SystemInfo,
} from "@/types/backend";

export const TAURI_EVENTS = {
  ACTIVITY_LOGGED: "activity://logged",
  PROCESS_SNAPSHOT: "process://snapshot-updated",
  INSTANCES_UPDATED: "instances://updated",
  CLOSE_CONFIRMATION_REQUIRED: "app://close-confirmation-required",
  ACCOUNT_LOGIN_RESULT: "account://login-result",
} as const;

const DESKTOP_REQUIRED_MSG =
  "Esta operación requiere ejecutar Doble X Manager en modo escritorio (Tauri 2 / Windows).";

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
    appVersion: "0.2.0",
    phase: "Fase 2/3 — Motor Multi-Instancia",
    os: "web-preview",
    arch: "unknown",
    startedAt: new Date().toISOString(),
    databaseReady: false,
    databaseSchemaVersion: 2,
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
    if (!isTauriRuntime()) return buildStandaloneSystemInfo();
    return invoke<SystemInfo>("get_system_info");
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    if (!isTauriRuntime()) return buildStandaloneSummary();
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
    if (!isTauriRuntime()) return [];
    return invoke<ActivityLogEntry[]>("get_activity_logs", {
      level: level ?? null,
      limit,
    });
  },

  async clearActivityLogs(): Promise<number> {
    if (!isTauriRuntime()) return 0;
    return invoke<number>("clear_activity_logs");
  },

  async getAppPreferences(): Promise<AppPreference[]> {
    if (!isTauriRuntime()) return buildStandaloneDefaultPrefs();
    return invoke<AppPreference[]>("get_app_preferences");
  },

  async updateAppPreference(key: string, value: string): Promise<AppPreference> {
    if (!isTauriRuntime()) {
      return { key, value, updatedAt: new Date().toISOString() };
    }
    return invoke<AppPreference>("update_app_preference", { key, value });
  },

  // Account Groups
  async listAccountGroups(): Promise<AccountGroup[]> {
    if (!isTauriRuntime()) return [];
    return invoke<AccountGroup[]>("list_account_groups");
  },

  async createAccountGroup(name: string, colorHex: string): Promise<AccountGroup> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<AccountGroup>("create_account_group", { name, colorHex });
  },

  async updateAccountGroup(id: string, name: string, colorHex: string): Promise<AccountGroup> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<AccountGroup>("update_account_group", { id, name, colorHex });
  },

  async deleteAccountGroup(id: string): Promise<boolean> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<boolean>("delete_account_group", { id });
  },

  // Accounts
  async listAccounts(): Promise<AccountRecord[]> {
    if (!isTauriRuntime()) return [];
    return invoke<AccountRecord[]>("list_accounts");
  },

  async addAccountByCookie(
    cookie: string,
    groupId?: string | null,
    notes?: string | null
  ): Promise<AccountRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<AccountRecord>("add_account_by_cookie", {
      cookie,
      groupId: groupId ?? null,
      notes: notes ?? null,
    });
  },

  async openRobloxLoginWindow(groupId?: string | null): Promise<void> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<void>("open_roblox_login_window", { groupId: groupId ?? null });
  },

  async verifyAccountSession(accountId: string): Promise<AccountRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<AccountRecord>("verify_account_session", { accountId });
  },

  async updateAccount(
    id: string,
    groupId?: string | null,
    notes?: string | null
  ): Promise<AccountRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<AccountRecord>("update_account", {
      id,
      groupId: groupId ?? null,
      notes: notes ?? null,
    });
  },

  async deleteAccount(id: string): Promise<boolean> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<boolean>("delete_account", { id });
  },

  async getAccountsPresence(): Promise<RobloxPresence[]> {
    if (!isTauriRuntime()) return [];
    return invoke<RobloxPresence[]>("get_accounts_presence");
  },

  // Games & Private Servers
  async listGames(): Promise<GameRecord[]> {
    if (!isTauriRuntime()) return [];
    return invoke<GameRecord[]>("list_games");
  },

  async lookupRobloxGame(placeId: number): Promise<RobloxGameDetails> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<RobloxGameDetails>("lookup_roblox_game", { placeId });
  },

  async searchRobloxGames(query: string): Promise<RobloxGameSearchItem[]> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<RobloxGameSearchItem[]>("search_roblox_games", { query });
  },

  async listGamePublicServers(
    placeId: number,
    ascending = false,
    cursor?: string | null
  ): Promise<RobloxServerPage> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<RobloxServerPage>("list_game_public_servers", {
      placeId,
      ascending,
      cursor: cursor ?? null,
    });
  },

  async createGame(params: {
    placeId: number;
    name?: string | null;
    universeId?: number | null;
    isFavorite?: boolean;
    thumbnailUrl?: string | null;
  }): Promise<GameRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<GameRecord>("create_game", {
      placeId: params.placeId,
      name: params.name ?? null,
      universeId: params.universeId ?? null,
      isFavorite: params.isFavorite ?? false,
      thumbnailUrl: params.thumbnailUrl ?? null,
    });
  },

  async updateGame(id: string, name: string, isFavorite: boolean): Promise<GameRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<GameRecord>("update_game", { id, name, isFavorite });
  },

  async toggleGameFavorite(id: string): Promise<GameRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<GameRecord>("toggle_game_favorite", { id });
  },

  async deleteGame(id: string): Promise<boolean> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<boolean>("delete_game", { id });
  },

  async listPrivateServers(gameId?: string | null): Promise<PrivateServerRecord[]> {
    if (!isTauriRuntime()) return [];
    return invoke<PrivateServerRecord[]>("list_private_servers", {
      gameId: gameId ?? null,
    });
  },

  async createPrivateServer(params: {
    gameId: string;
    name: string;
    accessCodeRef: string;
    notes?: string | null;
  }): Promise<PrivateServerRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<PrivateServerRecord>("create_private_server", {
      gameId: params.gameId,
      name: params.name,
      accessCodeRef: params.accessCodeRef,
      notes: params.notes ?? null,
    });
  },

  async updatePrivateServer(params: {
    id: string;
    name: string;
    accessCodeRef: string;
    notes?: string | null;
  }): Promise<PrivateServerRecord> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<PrivateServerRecord>("update_private_server", {
      id: params.id,
      name: params.name,
      accessCodeRef: params.accessCodeRef,
      notes: params.notes ?? null,
    });
  },

  async deletePrivateServer(id: string): Promise<boolean> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<boolean>("delete_private_server", { id });
  },

  // Instances & Win32
  async getMultiInstanceStatus(): Promise<MultiInstanceStatus> {
    if (!isTauriRuntime()) {
      return {
        guardState: "standalone",
        robloxExePath: null,
        activeSupervisedCount: 0,
      };
    }
    return invoke<MultiInstanceStatus>("get_multi_instance_status");
  },

  async listSupervisedInstances(): Promise<SupervisedInstance[]> {
    if (!isTauriRuntime()) return [];
    return invoke<SupervisedInstance[]>("list_supervised_instances");
  },

  async launchRobloxInstances(params: {
    accountIds: string[];
    placeId: number;
    gameId?: string | null;
    gameName?: string | null;
    privateServerId?: string | null;
    jobId?: string | null;
  }): Promise<LaunchAccountResult[]> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<LaunchAccountResult[]>("launch_roblox_instances", {
      accountIds: params.accountIds,
      placeId: params.placeId,
      gameId: params.gameId ?? null,
      gameName: params.gameName ?? null,
      privateServerId: params.privateServerId ?? null,
      jobId: params.jobId ?? null,
    });
  },

  async focusInstance(pid: number): Promise<boolean> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<boolean>("focus_instance", { pid });
  },

  async relaunchInstance(pid: number): Promise<LaunchAccountResult> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<LaunchAccountResult>("relaunch_instance", { pid });
  },

  async closeInstance(pid: number): Promise<boolean> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<boolean>("close_instance", { pid });
  },

  async closeAllInstances(): Promise<number> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<number>("close_all_instances");
  },

  async getMonitors(): Promise<MonitorInfo[]> {
    if (!isTauriRuntime()) return [];
    return invoke<MonitorInfo[]>("get_monitors");
  },

  async applyInstancesGridLayout(options: GridLayoutOptions): Promise<number> {
    if (!isTauriRuntime()) throw new Error(DESKTOP_REQUIRED_MSG);
    return invoke<number>("apply_instances_grid_layout", { options });
  },

  async confirmAppClose(closeInstances: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>("confirm_app_close", { closeInstances });
  },

  // Event Listeners
  async onActivityLogged(
    callback: (entry: ActivityLogEntry) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<{ entry: ActivityLogEntry }>(TAURI_EVENTS.ACTIVITY_LOGGED, (event) => {
      if (event.payload?.entry) callback(event.payload.entry);
    });
  },

  async onProcessSnapshot(
    callback: (snapshot: ProcessSnapshot) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<{ snapshot: ProcessSnapshot }>(TAURI_EVENTS.PROCESS_SNAPSHOT, (event) => {
      if (event.payload?.snapshot) callback(event.payload.snapshot);
    });
  },

  async onInstancesUpdated(
    callback: (instances: SupervisedInstance[]) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<{ instances: SupervisedInstance[] }>(
      TAURI_EVENTS.INSTANCES_UPDATED,
      (event) => {
        if (event.payload?.instances) callback(event.payload.instances);
      }
    );
  },

  async onCloseConfirmationRequired(
    callback: (payload: CloseConfirmationEvent) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<CloseConfirmationEvent>(
      TAURI_EVENTS.CLOSE_CONFIRMATION_REQUIRED,
      (event) => {
        if (event.payload) callback(event.payload);
      }
    );
  },

  async onAccountLoginResult(
    callback: (payload: AccountLoginResultEvent) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<AccountLoginResultEvent>(TAURI_EVENTS.ACCOUNT_LOGIN_RESULT, (event) => {
      if (event.payload) callback(event.payload);
    });
  },
};
