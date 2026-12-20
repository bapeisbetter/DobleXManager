export type BackendMode = "tauri" | "standalone";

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

export interface VaultSecurityStatus {
  dpapiAvailable: boolean;
  platform: string;
  storedEntries: number;
  policySummary: string;
}

export interface ApiCacheStats {
  entries: number;
  hits: number;
  misses: number;
}

export interface SystemInfo {
  appName: string;
  version: string;
  os: string;
  arch: string;
  databasePath: string;
  databaseReady: boolean;
  schemaVersion: number;
  startedAt: string;
  vaultStatus: VaultSecurityStatus;
  apiCache: ApiCacheStats;
}

export interface EntityCounts {
  accounts: number;
  groups: number;
  games: number;
  privateServers: number;
  workspaceProfiles: number;
  activityLogs: number;
}

export interface RobloxProcessInfo {
  pid: number;
  startTimeSecs: number;
  startedAt: string | null;
  instanceId: string;
  name: string;
  exePath: string | null;
  status: string;
  memoryMb: number;
  cpuPercent: number;
  runTimeSecs: number;
  hasWindow: boolean;
  windowTitle: string | null;
  windowRect: ScreenRect | null;
  monitorIndex: number | null;
  isMinimized: boolean;
}

export interface ProcessSnapshot {
  scannedAt: string;
  totalInstances: number;
  totalMemoryMb: number;
  totalCpuPercent: number;
  scanDurationMs: number;
  cpuNormalizationCores: number;
  processes: RobloxProcessInfo[];
}

export interface MetricsHistoryPoint {
  timestamp: string;
  totalCpuPercent: number;
  totalMemoryMb: number;
  processCount: number;
  appCpuPercent: number;
  appMemoryMb: number;
}

export interface AppSelfTelemetry {
  appPid: number;
  appCpuPercent: number;
  appMemoryMb: number;
  monitorState: "active" | "idle" | "paused_minimized" | "error_backoff" | "stopped" | string;
  activeIntervalMs: number | null;
  totalScans: number;
  lastScanDurationMs: number;
  avgScanDurationMs: number;
  consecutiveErrors: number;
  totalErrors: number;
  historySize: number;
  cpuNormalizationCores: number;
  cpuMeasurementMethod: string;
  lastScannedAt: string | null;
}

export interface TelemetryPayload {
  telemetry: AppSelfTelemetry;
  history: MetricsHistoryPoint[];
}

export interface ActivityLogEntry {
  id: string;
  level: "info" | "warn" | "error" | string;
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
  selfTelemetry: AppSelfTelemetry;
  metricsHistory: MetricsHistoryPoint[];
  backendStatus: string;
  databaseReady: boolean;
}

export interface AccountGroup {
  id: string;
  name: string;
  colorHex: string;
  sortOrder: number;
  createdAt: string;
}

export interface AccountRecord {
  id: string;
  username: string;
  displayName: string | null;
  robloxUserId: number | null;
  groupId: string | null;
  status: string;
  hasCredential: boolean;
  notes: string | null;
  avatarUrl: string | null;
  lastVerifiedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicRobloxUser {
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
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

export interface RobloxGameInfo {
  placeId: number;
  universeId: number | null;
  name: string;
  creatorName: string | null;
  playing: number | null;
  visits: number | null;
  maxPlayers: number | null;
  thumbnailUrl: string | null;
}

export interface PublicServerInfo {
  jobId: string;
  playing: number;
  maxPlayers: number;
  ping: number | null;
  fps: number | null;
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
  startTimeSecs: number;
  startedAt: string | null;
  instanceId: string;
  name: string;
  exePath: string | null;
  status: string;
  memoryMb: number;
  cpuPercent: number;
  runTimeSecs: number;
  hasWindow: boolean;
  windowTitle: string | null;
  windowRect: ScreenRect | null;
  monitorIndex: number | null;
  isMinimized: boolean;
  origin: "detected" | "supervised" | "launched" | string;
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

export interface LauncherEnvironmentStatus {
  launchMode: string;
  robloxExePath: string | null;
  activeDetectedCount: number;
  activeSupervisedCount: number;
  hasSavedWindowLayout: boolean;
}

export interface OfficialLaunchResult {
  success: boolean;
  placeId: number;
  uri: string;
  message: string;
}

export interface CloseProcessResult {
  pid: number;
  closed: boolean;
  method: string;
  message: string;
}

export interface GridLayoutOptions {
  cols?: number;
  rows?: number;
  gap?: number;
  margin?: number;
  monitorIndex?: number;
  spanAllMonitors?: boolean;
}

export interface WorkspaceProfile {
  id: string;
  name: string;
  description: string | null;
  expectedWindows: number;
  layoutMode: string;
  cols: number | null;
  rows: number | null;
  monitorIndex: number | null;
  spanAllMonitors: boolean;
  gap: number;
  margin: number;
  createdAt: string;
  updatedAt: string;
}

export interface CloseConfirmationPayload {
  activeInstances: number;
}

export interface NotificationItem {
  id: string;
  type: "info" | "success" | "warning" | "error";
  title: string;
  message?: string;
  createdAt: number;
}

export type OAuthAuthState =
  | "local_only"
  | "authorization_pending"
  | "authorized"
  | "expired"
  | "revoked"
  | "authorization_error"
  | "disconnected";

export interface OAuthConfigStatus {
  configured: boolean;
  clientIdPreview: string | null;
  redirectUri: string;
  scopes: string;
  dpapiAvailable: boolean;
  missingRequirements: string[];
  notice: string;
}

export interface OAuthLinkResult {
  accountId: string;
  oauthState: OAuthAuthState | string;
  subject: string | null;
  username: string | null;
  displayName: string | null;
  profileUrl: string | null;
  avatarUrl: string | null;
  accountCreatedAt: string | null;
  scopes: string | null;
  expiresAt: string | null;
  message: string;
}

export interface AccountExtendedMeta {
  accountId: string;
  profileUrl: string | null;
  tags: string[];
  isFavorite: boolean;
  oauthState: OAuthAuthState | string;
  oauthScopes: string | null;
  oauthExpiresAt: string | null;
  oauthSubject: string | null;
  accountCreatedAt: string | null;
  oauthLastError: string | null;
}

export interface GroupExtendedMeta {
  groupId: string;
  description: string | null;
  icon: string;
}

export interface PresetRecord {
  id: string;
  name: string;
  description: string | null;
  payloadJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredNotification {
  id: string;
  category: string;
  level: "info" | "success" | "warning" | "error" | string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  filePath: string;
  sizeBytes: number;
  status: string;
  schemaVersion: number;
  createdAt: string;
}

export interface DiagnosticCheck {
  id: string;
  name: string;
  status: "ok" | "warn" | "error" | string;
  detail: string;
}

export interface DiagnosticReport {
  generatedAt: string;
  appVersion: string;
  os: string;
  arch: string;
  schemaVersion: number;
  checks: DiagnosticCheck[];
  recentErrorCount: number;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  changelog: string | null;
  checkedAt: string;
  statusMessage: string;
}

export interface CloseHistoryEntry {
  pid: number;
  method: string;
  closed: boolean;
  message: string;
  timestamp: string;
}
