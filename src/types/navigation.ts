export type NavSectionId =
  | "dashboard"
  | "open-roblox"
  | "accounts"
  | "overview"
  | "games"
  | "private-servers"
  | "macros"
  | "anti-afk"
  | "logs"
  | "settings";

export type NavGroupId = "core" | "management" | "automation" | "system";

export interface NavItemConfig {
  id: NavSectionId;
  label: string;
  title: string;
  subtitle: string;
  group: NavGroupId;
  phaseStatus: "phase-1" | "upcoming";
  plannedPhase?: string;
}
