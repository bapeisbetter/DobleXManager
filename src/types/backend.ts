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
