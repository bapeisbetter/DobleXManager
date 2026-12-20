export type NavSectionId =
  | "dashboard"
  | "accounts"
  | "overview"
  | "open-roblox"
  | "groups"
  | "games"
  | "private-servers"
  | "workspace"
  | "presets"
  | "performance"
  | "diagnostics"
  | "activity"
  | "notifications"
  | "logs"
  | "updates"
  | "settings";

export type NavGroupId = "main" | "management" | "system" | "application";

export interface NavItemConfig {
  id: NavSectionId;
  label: string;
  title: string;
  subtitle: string;
  group: NavGroupId;
  phaseStatus: "active";
}
