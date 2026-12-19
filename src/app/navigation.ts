import type { NavGroupId, NavItemConfig, NavSectionId } from "@/types/navigation";

export const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  core: "Principal",
  management: "Gestión",
  tools: "Espacio y Rendimiento",
  system: "Sistema",
};

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    title: "Dashboard",
    subtitle: "Resumen operativo, telemetría en vivo, gráficas históricas y actividad reciente",
    group: "core",
    phaseStatus: "active",
  },
  {
    id: "overview",
    label: "Processes",
    title: "Process Manager",
    subtitle: "Supervisión centralizada de procesos Roblox, estado de ventanas Win32 y cierre seguro",
    group: "core",
    phaseStatus: "active",
  },
  {
    id: "open-roblox",
    label: "Open Roblox",
    title: "Lanzador Oficial",
    subtitle: "Lanzamiento explícito vía protocolo oficial roblox:// hacia experiencias o servidores",
    group: "core",
    phaseStatus: "active",
  },
  {
    id: "accounts",
    label: "Accounts",
    title: "Account Manager",
    subtitle: "Perfiles de cuentas, grupos, consulta pública de Roblox y organización por lotes",
    group: "management",
    phaseStatus: "active",
  },
  {
    id: "games",
    label: "Games",
    title: "Games",
    subtitle: "Catálogo local de experiencias, favoritos, búsqueda oficial y servidores públicos",
    group: "management",
    phaseStatus: "active",
  },
  {
    id: "private-servers",
    label: "Private Servers",
    title: "Private Servers",
    subtitle: "Servidores privados vinculados por experiencia con acceso oficial",
    group: "management",
    phaseStatus: "active",
  },
  {
    id: "workspace",
    label: "Workspace",
    title: "Workspace Manager",
    subtitle: "Detección multi-monitor, acomodo Win32 en cuadrícula, perfiles y restauración de ventanas",
    group: "tools",
    phaseStatus: "active",
  },
  {
    id: "performance",
    label: "Performance",
    title: "Performance Manager",
    subtitle: "Autotelemetría de DobleXManager, polling adaptativo y control de recursos",
    group: "tools",
    phaseStatus: "active",
  },
  {
    id: "logs",
    label: "Logs",
    title: "Logs y Auditoría",
    subtitle: "Registro persistente con filtros avanzados por nivel/categoría y exportación JSON/CSV",
    group: "system",
    phaseStatus: "active",
  },
  {
    id: "settings",
    label: "Settings",
    title: "Configuración",
    subtitle: "Preferencias persistentes, respaldo SQLite VACUUM INTO y políticas de seguridad",
    group: "system",
    phaseStatus: "active",
  },
];

export function getNavItemById(id: NavSectionId): NavItemConfig {
  return NAV_ITEMS.find((item) => item.id === id) ?? NAV_ITEMS[0];
}
