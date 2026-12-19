export type NavSectionId =
  | "dashboard"
  | "overview"
  | "open-roblox"
  | "accounts"
  | "workspace"
  | "performance"
  | "games"
  | "private-servers"
  | "logs"
  | "settings";

export type NavGroupId = "core" | "management" | "tools" | "system";

export interface NavItemConfig {
  id: NavSectionId;
  label: string;
  title: string;
  subtitle: string;
  group: NavGroupId;
  phaseStatus: "active";
}
