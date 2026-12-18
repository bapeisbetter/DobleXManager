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
    subtitle: "Lanzamiento multi-instancia autenticado por cuenta y destino",
    group: "core",
    phaseStatus: "phase-1",
  },
  {
    id: "accounts",
    label: "Accounts",
    title: "Accounts",
    subtitle: "Administración de cuentas, grupos y bóveda DPAPI",
    group: "management",
    phaseStatus: "phase-1",
  },
  {
    id: "overview",
    label: "Overview",
    title: "Overview",
    subtitle: "Supervisión en vivo de instancias, métricas y acomodo Win32",
    group: "management",
    phaseStatus: "phase-1",
  },
  {
    id: "games",
    label: "Games",
    title: "Games",
    subtitle: "Catálogo local de experiencias, favoritos y buscador Roblox",
    group: "management",
    phaseStatus: "phase-1",
  },
  {
    id: "private-servers",
    label: "Private Servers",
    title: "Private Servers",
    subtitle: "Servidores privados vinculados por juego y códigos de acceso",
    group: "management",
    phaseStatus: "phase-1",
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
