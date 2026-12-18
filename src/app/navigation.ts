import type { NavGroupId, NavItemConfig, NavSectionId } from "@/types/navigation";

export const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  core: "Principal",
  management: "Gestión",
  automation: "Utilidades",
  system: "Sistema",
};

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    title: "Dashboard",
    subtitle: "Resumen operativo, estado del sistema y actividad reciente",
    group: "core",
    phaseStatus: "phase-1",
  },
  {
    id: "open-roblox",
    label: "Open Roblox",
    title: "Open Roblox",
    subtitle: "Lanzamiento controlado de instancias del cliente de Roblox",
    group: "core",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 2",
  },
  {
    id: "accounts",
    label: "Accounts",
    title: "Accounts",
    subtitle: "Administración de cuentas, grupos y almacenamiento protegido",
    group: "management",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 2",
  },
  {
    id: "overview",
    label: "Overview",
    title: "Overview",
    subtitle: "Supervisión detallada de instancias activas y recursos",
    group: "management",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 2",
  },
  {
    id: "games",
    label: "Games",
    title: "Games",
    subtitle: "Catálogo local de experiencias y Place IDs favoritos",
    group: "management",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 3",
  },
  {
    id: "private-servers",
    label: "Private Servers",
    title: "Private Servers",
    subtitle: "Organización de servidores privados vinculados por juego",
    group: "management",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 3",
  },
  {
    id: "macros",
    label: "Macros",
    title: "Macros",
    subtitle: "Secuencias configurables y perfiles de entrada",
    group: "automation",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 4",
  },
  {
    id: "anti-afk",
    label: "Anti-AFK",
    title: "Anti-AFK",
    subtitle: "Control de inactividad por instancia supervisada",
    group: "automation",
    phaseStatus: "upcoming",
    plannedPhase: "Fase 4",
  },
  {
    id: "logs",
    label: "Logs",
    title: "Logs",
    subtitle: "Registro persistente de eventos y diagnósticos locales",
    group: "system",
    phaseStatus: "phase-1",
  },
  {
    id: "settings",
    label: "Settings",
    title: "Settings",
    subtitle: "Preferencias locales, persistencia SQLite y diagnóstico",
    group: "system",
    phaseStatus: "phase-1",
  },
];

export function getNavItemById(id: NavSectionId): NavItemConfig {
  return NAV_ITEMS.find((item) => item.id === id) ?? NAV_ITEMS[0];
}
