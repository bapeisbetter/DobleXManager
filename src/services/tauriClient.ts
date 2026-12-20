import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AccountExtendedMeta,
  BackupRecord,
  DiagnosticReport,
  GroupExtendedMeta,
  OAuthConfigStatus,
  OAuthLinkResult,
  PresetRecord,
  StoredNotification,
  UpdateCheckResult,
  AccountGroup,
  AccountRecord,
  ActivityLogEntry,
  AppPreference,
  AppSelfTelemetry,
  BackendMode,
  CloseConfirmationPayload,
  CloseProcessResult,
  DashboardSummary,
  GameRecord,
  GridLayoutOptions,
  LauncherEnvironmentStatus,
  MetricsHistoryPoint,
  MonitorInfo,
  OfficialLaunchResult,
  PrivateServerRecord,
  ProcessSnapshot,
  PublicRobloxUser,
  PublicServerInfo,
  RobloxGameInfo,
  SupervisedInstance,
  SystemInfo,
  TelemetryPayload,
  WorkspaceProfile,
} from "@/types/backend";

export function isTauriRuntime(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const win = window as unknown as Record<string, unknown>;
  return "__TAURI_INTERNALS__" in win || "__TAURI__" in win;
}

export function detectBackendMode(): BackendMode {
  return isTauriRuntime() ? "tauri" : "standalone";
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const DEFAULT_PREFERENCES_LIST: Array<[string, string]> = [
  ["theme", "dark"],
  ["density", "comfortable"],
  ["language", "es"],
  ["auto_scan_processes", "true"],
  ["process_poll_interval_ms", "3000"],
  ["process_idle_interval_ms", "12000"],
  ["pause_when_minimized", "true"],
  ["metrics_history_limit", "120"],
  ["confirm_on_close", "true"],
  ["notifications_enabled", "true"],
  ["notify_process_changes", "true"],
  ["log_retention_days", "30"],
  ["update_channel", "stable"],
];

interface StandaloneState {
  preferences: AppPreference[];
  logs: ActivityLogEntry[];
  groups: AccountGroup[];
  accounts: AccountRecord[];
  games: GameRecord[];
  privateServers: PrivateServerRecord[];
  workspaceProfiles: WorkspaceProfile[];
  history: MetricsHistoryPoint[];
  totalScans: number;
  monitorVisible: boolean;
  appMinimized: boolean;
}

function createInitialStandaloneState(): StandaloneState {
  const ts = nowIso();
  return {
    preferences: DEFAULT_PREFERENCES_LIST.map(([key, value]) => ({
      key,
      value,
      updatedAt: ts,
    })),
    logs: [
      {
        id: "standalone-init-1",
        level: "info",
        category: "system",
        message: "Modo vista previa web activo (sin runtime Tauri nativo).",
        createdAt: ts,
      },
    ],
    groups: [],
    accounts: [],
    games: [],
    privateServers: [],
    workspaceProfiles: [],
    history: [
      {
        timestamp: ts,
        totalCpuPercent: 0,
        totalMemoryMb: 0,
        processCount: 0,
        appCpuPercent: 0.4,
        appMemoryMb: 42.5,
      },
    ],
    totalScans: 1,
    monitorVisible: true,
    appMinimized: false,
  };
}

let standalone = createInitialStandaloneState();

export function resetStandaloneStateForTests(): void {
  standalone = createInitialStandaloneState();
}

function buildStandaloneSnapshot(): ProcessSnapshot {
  return {
    scannedAt: nowIso(),
    totalInstances: 0,
    totalMemoryMb: 0,
    totalCpuPercent: 0,
    scanDurationMs: 2,
    cpuNormalizationCores: 8,
    processes: [],
  };
}

function buildStandaloneTelemetry(): AppSelfTelemetry {
  const autoScan =
    standalone.preferences.find((p) => p.key === "auto_scan_processes")?.value !== "false";
  const baseMs = Number(
    standalone.preferences.find((p) => p.key === "process_poll_interval_ms")?.value ?? "3000",
  );
  const idleMs = Number(
    standalone.preferences.find((p) => p.key === "process_idle_interval_ms")?.value ?? "12000",
  );
  const pauseMin =
    standalone.preferences.find((p) => p.key === "pause_when_minimized")?.value !== "false";

  let monitorState = "active";
  let activeIntervalMs: number | null = baseMs;
  if (!autoScan) {
    monitorState = "stopped";
    activeIntervalMs = null;
  } else if (standalone.appMinimized && pauseMin) {
    monitorState = "paused_minimized";
    activeIntervalMs = null;
  } else if (!standalone.monitorVisible) {
    monitorState = "idle";
    activeIntervalMs = Math.max(baseMs, idleMs);
  }

  return {
    appPid: 0,
    appCpuPercent: 0.4,
    appMemoryMb: 42.5,
    monitorState,
    activeIntervalMs,
    totalScans: standalone.totalScans,
    lastScanDurationMs: 2,
    avgScanDurationMs: 2.0,
    consecutiveErrors: 0,
    totalErrors: 0,
    historySize: standalone.history.length,
    cpuNormalizationCores: 8,
    cpuMeasurementMethod: "sysinfo normalizado por núcleos lógicos (0–100%)",
    lastScannedAt: nowIso(),
  };
}

function pushStandaloneLog(level: string, category: string, message: string): void {
  standalone.logs.unshift({
    id: makeId("log"),
    level,
    category,
    message,
    createdAt: nowIso(),
  });
}

// ============================================================
// Sistema, Telemetría y Dashboard
// ============================================================

export async function getSystemInfo(): Promise<SystemInfo> {
  if (!isTauriRuntime()) {
    return {
      appName: "Doble X Manager",
      version: "0.3.0",
      os: "web-preview",
      arch: "browser",
      databasePath: "En memoria (modo vista previa)",
      databaseReady: true,
      schemaVersion: 3,
      startedAt: nowIso(),
      vaultStatus: {
        dpapiAvailable: false,
        platform: "browser",
        storedEntries: 0,
        policySummary:
          "DPAPI solo está disponible en Windows nativo. No se almacenan cookies ni contraseñas.",
      },
      apiCache: { entries: 0, hits: 0, misses: 0 },
    };
  }
  return invoke<SystemInfo>("get_system_info");
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  if (!isTauriRuntime()) {
    return {
      counts: {
        accounts: standalone.accounts.length,
        groups: standalone.groups.length,
        games: standalone.games.length,
        privateServers: standalone.privateServers.length,
        workspaceProfiles: standalone.workspaceProfiles.length,
        activityLogs: standalone.logs.length,
      },
      processSnapshot: buildStandaloneSnapshot(),
      recentActivity: standalone.logs.slice(0, 8),
      selfTelemetry: buildStandaloneTelemetry(),
      metricsHistory: [...standalone.history],
      backendStatus: "standalone",
      databaseReady: true,
    };
  }
  return invoke<DashboardSummary>("get_dashboard_summary");
}

export async function scanRobloxProcesses(silent = false): Promise<ProcessSnapshot> {
  if (!isTauriRuntime()) {
    standalone.totalScans += 1;
    const snap = buildStandaloneSnapshot();
    standalone.history.push({
      timestamp: snap.scannedAt,
      totalCpuPercent: snap.totalCpuPercent,
      totalMemoryMb: snap.totalMemoryMb,
      processCount: snap.totalInstances,
      appCpuPercent: 0.4,
      appMemoryMb: 42.5,
    });
    const limit = Number(
      standalone.preferences.find((p) => p.key === "metrics_history_limit")?.value ?? "120",
    );
    if (standalone.history.length > limit) {
      standalone.history = standalone.history.slice(-limit);
    }
    if (!silent) {
      pushStandaloneLog("info", "monitor", "Escaneo manual completado (0 procesos en vista previa).");
    }
    return snap;
  }
  return invoke<ProcessSnapshot>("scan_roblox_processes", { silent });
}

export async function getAppTelemetry(): Promise<TelemetryPayload> {
  if (!isTauriRuntime()) {
    return {
      telemetry: buildStandaloneTelemetry(),
      history: [...standalone.history],
    };
  }
  return invoke<TelemetryPayload>("get_app_telemetry");
}

export async function updateMonitorContext(params: {
  monitorVisible?: boolean;
  appMinimized?: boolean;
}): Promise<AppSelfTelemetry> {
  if (!isTauriRuntime()) {
    if (typeof params.monitorVisible === "boolean") {
      standalone.monitorVisible = params.monitorVisible;
    }
    if (typeof params.appMinimized === "boolean") {
      standalone.appMinimized = params.appMinimized;
    }
    return buildStandaloneTelemetry();
  }
  return invoke<AppSelfTelemetry>("update_monitor_context", {
    monitorVisible: params.monitorVisible ?? null,
    appMinimized: params.appMinimized ?? null,
  });
}

export async function clearMetricsHistory(): Promise<void> {
  if (!isTauriRuntime()) {
    standalone.history = [];
    return;
  }
  return invoke<void>("clear_metrics_history");
}

export async function clearApiCache(): Promise<number> {
  if (!isTauriRuntime()) {
    pushStandaloneLog("info", "system", "Caché de API pública limpiada (modo vista previa).");
    return 0;
  }
  return invoke<number>("clear_api_cache");
}

export async function createDatabaseBackup(): Promise<string> {
  if (!isTauriRuntime()) {
    const fakePath = `doblexmanager-backup-${Date.now()}.db`;
    pushStandaloneLog("info", "database", `Respaldo simulado en vista previa: ${fakePath}`);
    return fakePath;
  }
  return invoke<string>("create_database_backup");
}

// ============================================================
// Logs y Preferencias
// ============================================================

export async function getActivityLogs(
  level?: string,
  limit = 150,
): Promise<ActivityLogEntry[]> {
  if (!isTauriRuntime()) {
    const filtered =
      level && level !== "all"
        ? standalone.logs.filter((l) => l.level === level)
        : standalone.logs;
    return filtered.slice(0, limit);
  }
  return invoke<ActivityLogEntry[]>("get_activity_logs", {
    level: level && level !== "all" ? level : null,
    limit,
  });
}

export async function clearActivityLogs(): Promise<number> {
  if (!isTauriRuntime()) {
    const count = standalone.logs.length;
    standalone.logs = [];
    pushStandaloneLog("info", "logs", `Historial limpiado (${count} registro(s) eliminado(s)).`);
    return count;
  }
  return invoke<number>("clear_activity_logs");
}

export async function getAppPreferences(): Promise<AppPreference[]> {
  if (!isTauriRuntime()) {
    return [...standalone.preferences];
  }
  return invoke<AppPreference[]>("get_app_preferences");
}

export async function updateAppPreference(key: string, value: string): Promise<AppPreference> {
  if (!isTauriRuntime()) {
    const updated: AppPreference = { key, value, updatedAt: nowIso() };
    const idx = standalone.preferences.findIndex((p) => p.key === key);
    if (idx >= 0) {
      standalone.preferences[idx] = updated;
    } else {
      standalone.preferences.push(updated);
    }
    return updated;
  }
  return invoke<AppPreference>("update_app_preference", { key, value });
}

export async function resetAppPreferences(): Promise<AppPreference[]> {
  if (!isTauriRuntime()) {
    const ts = nowIso();
    standalone.preferences = DEFAULT_PREFERENCES_LIST.map(([key, value]) => ({
      key,
      value,
      updatedAt: ts,
    }));
    pushStandaloneLog("info", "settings", "Preferencias restauradas a valores por defecto.");
    return [...standalone.preferences];
  }
  return invoke<AppPreference[]>("reset_app_preferences");
}

// ============================================================
// Cuentas y Grupos (Seguro, sin cookies ni contraseñas)
// ============================================================

export async function listAccountGroups(): Promise<AccountGroup[]> {
  if (!isTauriRuntime()) return [...standalone.groups];
  return invoke<AccountGroup[]>("list_account_groups");
}

export async function createAccountGroup(name: string, colorHex: string): Promise<AccountGroup> {
  if (!isTauriRuntime()) {
    const grp: AccountGroup = {
      id: makeId("grp"),
      name: name.trim(),
      colorHex,
      sortOrder: standalone.groups.length,
      createdAt: nowIso(),
    };
    standalone.groups.push(grp);
    return grp;
  }
  return invoke<AccountGroup>("create_account_group", { name, colorHex });
}

export async function updateAccountGroup(
  id: string,
  name: string,
  colorHex: string,
): Promise<AccountGroup> {
  if (!isTauriRuntime()) {
    const grp = standalone.groups.find((g) => g.id === id);
    if (!grp) throw new Error("Grupo no encontrado");
    grp.name = name.trim();
    grp.colorHex = colorHex;
    return { ...grp };
  }
  return invoke<AccountGroup>("update_account_group", { id, name, colorHex });
}

export async function deleteAccountGroup(id: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    const before = standalone.groups.length;
    standalone.groups = standalone.groups.filter((g) => g.id !== id);
    standalone.accounts = standalone.accounts.map((a) =>
      a.groupId === id ? { ...a, groupId: null } : a,
    );
    return standalone.groups.length < before;
  }
  return invoke<boolean>("delete_account_group", { id });
}

export async function listAccounts(): Promise<AccountRecord[]> {
  if (!isTauriRuntime()) return [...standalone.accounts];
  return invoke<AccountRecord[]>("list_accounts");
}

export async function lookupPublicRobloxUser(username: string): Promise<PublicRobloxUser> {
  if (!isTauriRuntime()) {
    const clean = username.trim();
    if (!clean) throw new Error("Ingresa un nombre de usuario");
    return {
      userId: 100000 + clean.length * 1337,
      username: clean,
      displayName: clean,
      avatarUrl: null,
    };
  }
  return invoke<PublicRobloxUser>("lookup_public_roblox_user", { username });
}

export async function createAccountProfile(params: {
  username: string;
  displayName?: string | null;
  robloxUserId?: number | null;
  avatarUrl?: string | null;
  groupId?: string | null;
  status?: string | null;
  notes?: string | null;
}): Promise<AccountRecord> {
  if (!isTauriRuntime()) {
    const ts = nowIso();
    const rec: AccountRecord = {
      id: makeId("acc"),
      username: params.username.trim(),
      displayName: params.displayName?.trim() || params.username.trim(),
      robloxUserId: params.robloxUserId ?? null,
      groupId: params.groupId ?? null,
      status: params.status ?? "active",
      hasCredential: false,
      notes: params.notes?.trim() || null,
      avatarUrl: params.avatarUrl ?? null,
      lastVerifiedAt: null,
      lastUsedAt: null,
      createdAt: ts,
      updatedAt: ts,
    };
    standalone.accounts.unshift(rec);
    pushStandaloneLog("info", "accounts", `Perfil creado: ${rec.username}.`);
    return rec;
  }
  return invoke<AccountRecord>("create_account_profile", {
    username: params.username,
    displayName: params.displayName ?? null,
    robloxUserId: params.robloxUserId ?? null,
    avatarUrl: params.avatarUrl ?? null,
    groupId: params.groupId ?? null,
    status: params.status ?? null,
    notes: params.notes ?? null,
  });
}

export async function updateAccount(params: {
  id: string;
  displayName?: string | null;
  groupId?: string | null;
  status?: string | null;
  notes?: string | null;
}): Promise<AccountRecord> {
  if (!isTauriRuntime()) {
    const acc = standalone.accounts.find((a) => a.id === params.id);
    if (!acc) throw new Error("Cuenta no encontrada");
    if (params.displayName !== undefined) acc.displayName = params.displayName;
    if (params.groupId !== undefined) acc.groupId = params.groupId;
    if (params.status) acc.status = params.status;
    if (params.notes !== undefined) acc.notes = params.notes;
    acc.updatedAt = nowIso();
    return { ...acc };
  }
  return invoke<AccountRecord>("update_account", {
    id: params.id,
    displayName: params.displayName ?? null,
    groupId: params.groupId ?? null,
    status: params.status ?? null,
    notes: params.notes ?? null,
  });
}

export async function deleteAccount(id: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    const before = standalone.accounts.length;
    standalone.accounts = standalone.accounts.filter((a) => a.id !== id);
    return standalone.accounts.length < before;
  }
  return invoke<boolean>("delete_account", { id });
}

export async function bulkAssignAccountGroup(
  accountIds: string[],
  groupId: string | null,
): Promise<number> {
  if (!isTauriRuntime()) {
    let count = 0;
    const idSet = new Set(accountIds);
    standalone.accounts = standalone.accounts.map((a) => {
      if (idSet.has(a.id)) {
        count += 1;
        return { ...a, groupId, updatedAt: nowIso() };
      }
      return a;
    });
    return count;
  }
  return invoke<number>("bulk_assign_account_group", { accountIds, groupId });
}

export async function bulkDeleteAccounts(accountIds: string[]): Promise<number> {
  if (!isTauriRuntime()) {
    const idSet = new Set(accountIds);
    const before = standalone.accounts.length;
    standalone.accounts = standalone.accounts.filter((a) => !idSet.has(a.id));
    return before - standalone.accounts.length;
  }
  return invoke<number>("bulk_delete_accounts", { accountIds });
}

// ============================================================
// Juegos y Servidores Privados
// ============================================================

export async function listGames(): Promise<GameRecord[]> {
  if (!isTauriRuntime()) return [...standalone.games];
  return invoke<GameRecord[]>("list_games");
}

export async function lookupRobloxGame(placeId: number): Promise<RobloxGameInfo> {
  if (!isTauriRuntime()) {
    return {
      placeId,
      universeId: placeId * 10,
      name: `Experiencia #${placeId}`,
      creatorName: "Roblox",
      playing: 1200,
      visits: 5000000,
      maxPlayers: 30,
      thumbnailUrl: null,
    };
  }
  return invoke<RobloxGameInfo>("lookup_roblox_game", { placeId });
}

export async function searchRobloxGames(query: string): Promise<RobloxGameInfo[]> {
  if (!isTauriRuntime()) {
    const q = query.trim();
    if (!q) return [];
    return [
      {
        placeId: 2753915549,
        universeId: 994732206,
        name: `${q} (Vista previa)`,
        creatorName: "Roblox Studio",
        playing: 4500,
        visits: 12000000,
        maxPlayers: 20,
        thumbnailUrl: null,
      },
    ];
  }
  return invoke<RobloxGameInfo[]>("search_roblox_games", { query });
}

export async function listGamePublicServers(
  placeId: number,
  limit = 25,
): Promise<PublicServerInfo[]> {
  if (!isTauriRuntime()) {
    return [
      {
        jobId: `preview-job-${placeId}-1`,
        playing: 8,
        maxPlayers: 20,
        ping: 64,
        fps: 59.8,
      },
    ];
  }
  return invoke<PublicServerInfo[]>("list_game_public_servers", { placeId, limit });
}

export async function createGame(params: {
  placeId: number;
  name?: string;
  universeId?: number | null;
  isFavorite?: boolean;
  thumbnailUrl?: string | null;
}): Promise<GameRecord> {
  if (!isTauriRuntime()) {
    const rec: GameRecord = {
      id: makeId("game"),
      placeId: params.placeId,
      universeId: params.universeId ?? null,
      name: params.name?.trim() || `Place ${params.placeId}`,
      isFavorite: Boolean(params.isFavorite),
      thumbnailUrl: params.thumbnailUrl ?? null,
      lastPlayedAt: null,
      createdAt: nowIso(),
    };
    standalone.games.unshift(rec);
    return rec;
  }
  return invoke<GameRecord>("create_game", {
    placeId: params.placeId,
    name: params.name ?? null,
    universeId: params.universeId ?? null,
    isFavorite: params.isFavorite ?? false,
    thumbnailUrl: params.thumbnailUrl ?? null,
  });
}

export async function updateGame(
  id: string,
  name: string,
  isFavorite: boolean,
): Promise<GameRecord> {
  if (!isTauriRuntime()) {
    const g = standalone.games.find((item) => item.id === id);
    if (!g) throw new Error("Juego no encontrado");
    g.name = name.trim();
    g.isFavorite = isFavorite;
    return { ...g };
  }
  return invoke<GameRecord>("update_game", { id, name, isFavorite });
}

export async function toggleGameFavorite(id: string): Promise<GameRecord> {
  if (!isTauriRuntime()) {
    const g = standalone.games.find((item) => item.id === id);
    if (!g) throw new Error("Juego no encontrado");
    g.isFavorite = !g.isFavorite;
    return { ...g };
  }
  return invoke<GameRecord>("toggle_game_favorite", { id });
}

export async function deleteGame(id: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    const before = standalone.games.length;
    standalone.games = standalone.games.filter((g) => g.id !== id);
    standalone.privateServers = standalone.privateServers.filter((ps) => ps.gameId !== id);
    return standalone.games.length < before;
  }
  return invoke<boolean>("delete_game", { id });
}

export async function listPrivateServers(gameId?: string): Promise<PrivateServerRecord[]> {
  if (!isTauriRuntime()) {
    return gameId
      ? standalone.privateServers.filter((ps) => ps.gameId === gameId)
      : [...standalone.privateServers];
  }
  return invoke<PrivateServerRecord[]>("list_private_servers", { gameId: gameId ?? null });
}

export async function createPrivateServer(params: {
  gameId: string;
  name: string;
  accessCodeRef: string;
  notes?: string | null;
}): Promise<PrivateServerRecord> {
  if (!isTauriRuntime()) {
    const g = standalone.games.find((item) => item.id === params.gameId);
    const rec: PrivateServerRecord = {
      id: makeId("ps"),
      gameId: params.gameId,
      gameName: g?.name ?? null,
      placeId: g?.placeId ?? null,
      name: params.name.trim(),
      accessCodeRef: params.accessCodeRef.trim(),
      notes: params.notes?.trim() || null,
      createdAt: nowIso(),
    };
    standalone.privateServers.unshift(rec);
    return rec;
  }
  return invoke<PrivateServerRecord>("create_private_server", {
    gameId: params.gameId,
    name: params.name,
    accessCodeRef: params.accessCodeRef,
    notes: params.notes ?? null,
  });
}

export async function updatePrivateServer(params: {
  id: string;
  name: string;
  accessCodeRef: string;
  notes?: string | null;
}): Promise<PrivateServerRecord> {
  if (!isTauriRuntime()) {
    const ps = standalone.privateServers.find((item) => item.id === params.id);
    if (!ps) throw new Error("Servidor privado no encontrado");
    ps.name = params.name.trim();
    ps.accessCodeRef = params.accessCodeRef.trim();
    ps.notes = params.notes?.trim() || null;
    return { ...ps };
  }
  return invoke<PrivateServerRecord>("update_private_server", {
    id: params.id,
    name: params.name,
    accessCodeRef: params.accessCodeRef,
    notes: params.notes ?? null,
  });
}

export async function deletePrivateServer(id: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    const before = standalone.privateServers.length;
    standalone.privateServers = standalone.privateServers.filter((ps) => ps.id !== id);
    return standalone.privateServers.length < before;
  }
  return invoke<boolean>("delete_private_server", { id });
}

// ============================================================
// Procesos, Lanzador Oficial y Workspace Win32
// ============================================================

export async function getLauncherStatus(): Promise<LauncherEnvironmentStatus> {
  if (!isTauriRuntime()) {
    return {
      launchMode: "official_protocol_uri",
      robloxExePath: null,
      activeDetectedCount: 0,
      activeSupervisedCount: 0,
      hasSavedWindowLayout: false,
    };
  }
  return invoke<LauncherEnvironmentStatus>("get_launcher_status");
}

export async function listSupervisedInstances(): Promise<SupervisedInstance[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SupervisedInstance[]>("list_supervised_instances");
}

export async function launchRobloxExperience(params: {
  placeId: number;
  gameName?: string | null;
  privateServerId?: string | null;
  jobId?: string | null;
}): Promise<OfficialLaunchResult> {
  if (!isTauriRuntime()) {
    const uri = `roblox://experiences/start?placeId=${params.placeId}`;
    pushStandaloneLog("info", "launcher", `Lanzamiento oficial simulado: ${uri}`);
    return {
      success: true,
      placeId: params.placeId,
      uri,
      message: "Vista previa web: en Windows abrirá el protocolo oficial roblox://.",
    };
  }
  return invoke<OfficialLaunchResult>("launch_roblox_experience", {
    placeId: params.placeId,
    gameName: params.gameName ?? null,
    privateServerId: params.privateServerId ?? null,
    jobId: params.jobId ?? null,
  });
}

export async function superviseProcess(params: {
  pid: number;
  startTimeSecs: number;
  accountId?: string | null;
  accountUsername?: string | null;
  gameName?: string | null;
  placeId?: number | null;
}): Promise<SupervisedInstance[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SupervisedInstance[]>("supervise_process", {
    pid: params.pid,
    startTimeSecs: params.startTimeSecs,
    accountId: params.accountId ?? null,
    accountUsername: params.accountUsername ?? null,
    gameName: params.gameName ?? null,
    placeId: params.placeId ?? null,
  });
}

export async function unsuperviseProcess(instanceId: string): Promise<SupervisedInstance[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SupervisedInstance[]>("unsupervise_process", { instanceId });
}

export async function focusInstance(pid: number, startTimeSecs?: number): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("focus_instance", { pid, startTimeSecs: startTimeSecs ?? null });
}

export async function closeInstance(
  pid: number,
  startTimeSecs?: number,
  force = false,
): Promise<CloseProcessResult> {
  if (!isTauriRuntime()) {
    return {
      pid,
      closed: false,
      method: "none",
      message: "Control de procesos disponible en Windows nativo.",
    };
  }
  return invoke<CloseProcessResult>("close_instance", {
    pid,
    startTimeSecs: startTimeSecs ?? null,
    force,
  });
}

export async function closeAllInstances(force = false): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("close_all_instances", { force });
}

export async function getMonitors(): Promise<MonitorInfo[]> {
  if (!isTauriRuntime()) {
    return [
      {
        index: 0,
        device: "DISPLAY1 (Vista previa)",
        workArea: { left: 0, top: 0, right: 1920, bottom: 1040 },
        isPrimary: true,
      },
    ];
  }
  return invoke<MonitorInfo[]>("get_monitors");
}

export async function applyInstancesGridLayout(options: GridLayoutOptions): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("apply_instances_grid_layout", { options });
}

export async function restorePreviousWindowLayout(): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("restore_previous_window_layout");
}

export async function listWorkspaceProfiles(): Promise<WorkspaceProfile[]> {
  if (!isTauriRuntime()) return [...standalone.workspaceProfiles];
  return invoke<WorkspaceProfile[]>("list_workspace_profiles");
}

export async function createWorkspaceProfile(params: {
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
}): Promise<WorkspaceProfile> {
  if (!isTauriRuntime()) {
    const ts = nowIso();
    const prof: WorkspaceProfile = {
      id: makeId("wsp"),
      name: params.name.trim(),
      description: params.description?.trim() || null,
      expectedWindows: params.expectedWindows,
      layoutMode: params.layoutMode,
      cols: params.cols ?? null,
      rows: params.rows ?? null,
      monitorIndex: params.monitorIndex ?? null,
      spanAllMonitors: params.spanAllMonitors,
      gap: params.gap,
      margin: params.margin,
      createdAt: ts,
      updatedAt: ts,
    };
    standalone.workspaceProfiles.unshift(prof);
    return prof;
  }
  return invoke<WorkspaceProfile>("create_workspace_profile", {
    name: params.name,
    description: params.description ?? null,
    expectedWindows: params.expectedWindows,
    layoutMode: params.layoutMode,
    cols: params.cols ?? null,
    rows: params.rows ?? null,
    monitorIndex: params.monitorIndex ?? null,
    spanAllMonitors: params.spanAllMonitors,
    gap: params.gap,
    margin: params.margin,
  });
}

export async function deleteWorkspaceProfile(id: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    const before = standalone.workspaceProfiles.length;
    standalone.workspaceProfiles = standalone.workspaceProfiles.filter((p) => p.id !== id);
    return standalone.workspaceProfiles.length < before;
  }
  return invoke<boolean>("delete_workspace_profile", { id });
}

export async function confirmAppClose(closeInstances: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("confirm_app_close", { closeInstances });
}

// ============================================================
// Suscripción a eventos IPC
// ============================================================

export async function subscribeToBackendEvents(handlers: {
  onProcessUpdated?: (snapshot: ProcessSnapshot) => void;
  onActivityLogged?: (entry: ActivityLogEntry) => void;
  onPreferenceUpdated?: (pref: AppPreference) => void;
  onTelemetryUpdated?: (telemetry: AppSelfTelemetry) => void;
  onCloseConfirmationRequested?: (payload: CloseConfirmationPayload) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }

  const unlisteners: UnlistenFn[] = [];
  if (handlers.onProcessUpdated) {
    unlisteners.push(
      await listen<ProcessSnapshot>("process://updated", (e) =>
        handlers.onProcessUpdated?.(e.payload),
      ),
    );
  }
  if (handlers.onActivityLogged) {
    unlisteners.push(
      await listen<ActivityLogEntry>("activity://logged", (e) =>
        handlers.onActivityLogged?.(e.payload),
      ),
    );
  }
  if (handlers.onPreferenceUpdated) {
    unlisteners.push(
      await listen<AppPreference>("preference://updated", (e) =>
        handlers.onPreferenceUpdated?.(e.payload),
      ),
    );
  }
  if (handlers.onTelemetryUpdated) {
    unlisteners.push(
      await listen<AppSelfTelemetry>("telemetry://updated", (e) =>
        handlers.onTelemetryUpdated?.(e.payload),
      ),
    );
  }
  if (handlers.onCloseConfirmationRequested) {
    unlisteners.push(
      await listen<CloseConfirmationPayload>("app://confirm-close", (e) =>
        handlers.onCloseConfirmationRequested?.(e.payload),
      ),
    );
  }

  return () => {
    for (const unlisten of unlisteners) {
      try {
        unlisten();
      } catch {
        // ignore cleanup errors
      }
    }
  };
}

// ============================================================================
async function safeInvoke<T>(
  command: string,
  args: Record<string, unknown> | undefined,
  fallback: () => T,
): Promise<T> {
  if (isTauriRuntime()) {
    return invoke<T>(command, args);
  }
  return fallback();
}

// Phase 3 IPC Wrappers (OAuth 2.0, Extended Meta, Win32, Presets, Tools)
// ============================================================================

export async function getOAuthConfigStatus(): Promise<OAuthConfigStatus> {
  return safeInvoke<OAuthConfigStatus>("get_oauth_config_status", undefined, () => ({
    configured: false,
    clientIdPreview: null,
    redirectUri: "http://127.0.0.1:48921/oauth/callback",
    scopes: "openid profile",
    dpapiAvailable: false,
    missingRequirements: ["oauth_client_id"],
    notice:
      "Modo standalone sin backend Tauri. Configura un Client ID oficial de Roblox Open Cloud OAuth 2.0 en Settings > Accounts para vincular cuentas.",
  }));
}

export async function startRobloxOAuthLink(accountId: string): Promise<OAuthLinkResult> {
  return safeInvoke<OAuthLinkResult>("start_roblox_oauth_link", { accountId }, () => ({
    accountId,
    oauthState: "authorization_error",
    subject: null,
    username: null,
    displayName: null,
    profileUrl: null,
    avatarUrl: null,
    accountCreatedAt: null,
    scopes: null,
    expiresAt: null,
    message:
      "La autorización OAuth 2.0 requiere el entorno de escritorio Tauri con Client ID oficial configurado.",
  }));
}

export async function refreshAccountOAuth(accountId: string): Promise<OAuthLinkResult> {
  return safeInvoke<OAuthLinkResult>("refresh_account_oauth", { accountId }, () => ({
    accountId,
    oauthState: "expired",
    subject: null,
    username: null,
    displayName: null,
    profileUrl: null,
    avatarUrl: null,
    accountCreatedAt: null,
    scopes: null,
    expiresAt: null,
    message: "Renovación OAuth disponible únicamente en escritorio Tauri.",
  }));
}

export async function revokeAccountOAuth(accountId: string): Promise<boolean> {
  return safeInvoke<boolean>("revoke_account_oauth", { accountId }, () => true);
}

export async function listAccountExtendedMeta(): Promise<AccountExtendedMeta[]> {
  return safeInvoke<AccountExtendedMeta[]>("list_account_extended_meta", undefined, () => []);
}

export async function updateAccountExtendedMeta(params: {
  accountId: string;
  tags?: string[] | null;
  isFavorite?: boolean | null;
  profileUrl?: string | null;
}): Promise<void> {
  return safeInvoke<void>("update_account_extended_meta", params, () => undefined);
}

export async function listGroupExtendedMeta(): Promise<GroupExtendedMeta[]> {
  return safeInvoke<GroupExtendedMeta[]>("list_group_extended_meta", undefined, () => []);
}

export async function updateGroupExtended(params: {
  id: string;
  name: string;
  colorHex: string;
  description?: string | null;
  icon?: string | null;
  sortOrder?: number | null;
}): Promise<AccountGroup> {
  return safeInvoke<AccountGroup>("update_group_extended", params, () => ({
    id: params.id,
    name: params.name,
    colorHex: params.colorHex,
    sortOrder: params.sortOrder ?? 0,
    createdAt: new Date().toISOString(),
  }));
}

export async function deleteGroupWithReassignment(
  id: string,
  reassignToGroupId?: string | null,
): Promise<boolean> {
  return safeInvoke<boolean>(
    "delete_group_with_reassignment",
    { id, reassignToGroupId: reassignToGroupId ?? null },
    () => true,
  );
}

export async function minimizeInstance(pid: number, startTimeSecs?: number): Promise<boolean> {
  return safeInvoke<boolean>("minimize_instance", { pid, startTimeSecs: startTimeSecs ?? null }, () => true);
}

export async function restoreInstance(pid: number, startTimeSecs?: number): Promise<boolean> {
  return safeInvoke<boolean>("restore_instance", { pid, startTimeSecs: startTimeSecs ?? null }, () => true);
}

export async function listPresets(): Promise<PresetRecord[]> {
  return safeInvoke<PresetRecord[]>("list_presets", undefined, () => []);
}

export async function createPreset(params: {
  name: string;
  description?: string | null;
  payloadJson: string;
}): Promise<PresetRecord> {
  const now = new Date().toISOString();
  return safeInvoke<PresetRecord>("create_preset", params, () => ({
    id: `preset-${Date.now()}`,
    name: params.name,
    description: params.description ?? null,
    payloadJson: params.payloadJson,
    createdAt: now,
    updatedAt: now,
  }));
}

export async function updatePreset(params: {
  id: string;
  name: string;
  description?: string | null;
  payloadJson: string;
}): Promise<PresetRecord> {
  const now = new Date().toISOString();
  return safeInvoke<PresetRecord>("update_preset", params, () => ({
    id: params.id,
    name: params.name,
    description: params.description ?? null,
    payloadJson: params.payloadJson,
    createdAt: now,
    updatedAt: now,
  }));
}

export async function deletePreset(id: string): Promise<boolean> {
  return safeInvoke<boolean>("delete_preset", { id }, () => true);
}

export async function listStoredNotifications(limit?: number): Promise<StoredNotification[]> {
  return safeInvoke<StoredNotification[]>(
    "list_stored_notifications",
    { limit: limit ?? 100 },
    () => [],
  );
}

export async function markNotificationRead(id: string, isRead: boolean): Promise<boolean> {
  return safeInvoke<boolean>("mark_notification_read", { id, isRead }, () => true);
}

export async function markAllNotificationsRead(): Promise<number> {
  return safeInvoke<number>("mark_all_notifications_read", undefined, () => 0);
}

export async function deleteStoredNotification(id: string): Promise<boolean> {
  return safeInvoke<boolean>("delete_stored_notification", { id }, () => true);
}

export async function clearStoredNotifications(): Promise<number> {
  return safeInvoke<number>("clear_stored_notifications", undefined, () => 0);
}

export async function listBackups(): Promise<BackupRecord[]> {
  return safeInvoke<BackupRecord[]>("list_backups", undefined, () => []);
}

export async function validateDatabaseBackup(filePath: string): Promise<string> {
  return safeInvoke<string>("validate_database_backup", { filePath }, () => "ok");
}

export async function runSystemDiagnostics(): Promise<DiagnosticReport> {
  return safeInvoke<DiagnosticReport>("run_system_diagnostics", undefined, () => ({
    generatedAt: new Date().toISOString(),
    appVersion: "0.4.0",
    os: "standalone",
    arch: "browser",
    schemaVersion: 4,
    checks: [
      {
        id: "sqlite",
        name: "Integridad de base de datos SQLite",
        status: "ok",
        detail: "Modo standalone (sin backend nativo activo)",
      },
      {
        id: "oauth",
        name: "Configuración Roblox OAuth 2.0",
        status: "warn",
        detail: "Client ID de Roblox Open Cloud aún no configurado.",
      },
    ],
    recentErrorCount: 0,
  }));
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  return safeInvoke<UpdateCheckResult>("check_for_updates", undefined, () => ({
    currentVersion: "0.4.0",
    latestVersion: "0.4.0",
    updateAvailable: false,
    releaseUrl: "https://github.com/bapeisbetter/DobleXManager/releases",
    changelog: "Versión actual 0.4.0 (modo standalone).",
    checkedAt: new Date().toISOString(),
    statusMessage: "Estas ejecutando la versión actual 0.4.0.",
  }));
}
