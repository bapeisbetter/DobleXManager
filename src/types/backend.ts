export type BackendMode = "tauri" | "standalone";

export type ActivityLevel = "info" | "warn" | "error";

export interface BackendError {
  code: string;
  message: string;
}

export interface SystemInfo {
  appName: string;
  appVersion: string;
  phase: string;
  os: string;
  arch: string;
  startedAt: string;
  databaseReady: boolean;
  databaseSchemaVersion: number;
  databasePath: string;
}

export interface RobloxProcessInfo {
  pid: number;
  name: string;
  memoryMb: number;
  cpuPercent: number;
  runTimeSecs: number;
}

export interface ProcessSnapshot {
  scannedAt: string;
  totalInstances: number;
  totalMemoryMb: number;
  processes: RobloxProcessInfo[];
}

export interface EntityCounts {
  accounts: number;
  groups: number;
  games: number;
  privateServers: number;
  activityLogs: number;
}

export interface ActivityLogEntry {
  id: string;
  level: ActivityLevel;
  category: string;
  message: string;
  createdAt: string;
}

export interface AppPreference {
  key: string;
  value: string;
  updatedAt: string;
}

export interface DashboardSummary {
  counts: EntityCounts;
  processSnapshot: ProcessSnapshot;
  recentActivity: ActivityLogEntry[];
  backendStatus: "operational" | "standalone" | "degraded";
  databaseReady: boolean;
}

export interface NotificationItem {
  id: string;
  type: "info" | "success" | "warning" | "error";
  title: string;
  message?: string;
}

export interface AccountGroup {
  id: string;
  name: string;
  colorHex: string;
  sortOrder: number;
  createdAt: string;
}

export type AccountStatus = "verified" | "expired" | "locked" | "idle";

export interface AccountRecord {
  id: string;
  username: string;
  displayName: string | null;
  robloxUserId: number | null;
  groupId: string | null;
  status: AccountStatus;
  hasCredential: boolean;
  notes: string | null;
  avatarUrl: string | null;
  lastVerifiedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RobloxPresence {
  userId: number;
  presenceType: number;
  lastLocation: string;
  placeId: number | null;
  gameId: string | null;
}

export interface GameRecord {
  id: string;
  placeId: number;
  universeId: number | null;
  name: string;
  isFavorite: boolean;
  thumbnailUrl: string | null;
  lastPlayedAt: string | null;
  createdAt: string;
}

export interface RobloxGameDetails {
  placeId: number;
  universeId: number;
  name: string;
  playing: number;
  maxPlayers: number;
  creatorName: string | null;
  thumbnailUrl: string | null;
}

export interface RobloxGameSearchItem {
  placeId: number;
  universeId: number | null;
  name: string;
  playerCount: number;
}

export interface RobloxPublicServer {
  id: string;
  playing: number;
  maxPlayers: number;
  ping: number | null;
  fps: number | null;
}

export interface RobloxServerPage {
  nextPageCursor: string | null;
  servers: RobloxPublicServer[];
}

export interface PrivateServerRecord {
  id: string;
  gameId: string;
  gameName: string | null;
  placeId: number | null;
  name: string;
  accessCodeRef: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SupervisedInstance {
  pid: number;
  name: string;
  memoryMb: number;
  cpuPercent: number;
  runTimeSecs: number;
  hasWindow: boolean;
  managed: boolean;
  accountId: string | null;
  accountUsername: string | null;
  gameId: string | null;
  gameName: string | null;
  placeId: number | null;
  privateServerId: string | null;
  privateServerName: string | null;
  launchedAt: string | null;
}

export interface MultiInstanceStatus {
  guardState: string;
  robloxExePath: string | null;
  activeSupervisedCount: number;
}

export interface LaunchAccountResult {
  accountId: string;
  username: string;
  success: boolean;
  pid: number | null;
  message: string;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MonitorInfo {
  index: number;
  device: string;
  workArea: ScreenRect;
  isPrimary: boolean;
}

export interface GridLayoutOptions {
  cols?: number | null;
  rows?: number | null;
  gap?: number | null;
  margin?: number | null;
  monitorIndex?: number | null;
  spanAllMonitors?: boolean | null;
}

export interface AccountLoginResultEvent {
  success: boolean;
  accountId: string | null;
  username: string | null;
  message: string;
}

export interface CloseConfirmationEvent {
  activeInstances: number;
}

export interface LaunchPreset {
  placeId?: number;
  gameId?: string;
  gameName?: string;
  privateServerId?: string;
}
