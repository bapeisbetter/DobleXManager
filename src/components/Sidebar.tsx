import React from "react";
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FolderKanban,
  Gamepad2,
  Gauge,
  LayoutDashboard,
  LayoutGrid,
  Play,
  ScrollText,
  Server,
  Settings,
  Sliders,
  Stethoscope,
  Users,
} from "lucide-react";
import { NAV_GROUP_LABELS, NAV_ITEMS } from "@/app/navigation";
import type { NavGroupId, NavSectionId } from "@/types/navigation";
import { Button } from "./Button";

const SECTION_ICONS: Record<NavSectionId, React.ReactNode> = {
  dashboard: <LayoutDashboard size={17} />,
  accounts: <Users size={17} />,
  overview: <Activity size={17} />,
  "open-roblox": <Play size={17} />,
  groups: <FolderKanban size={17} />,
  games: <Gamepad2 size={17} />,
  "private-servers": <Server size={17} />,
  workspace: <LayoutGrid size={17} />,
  presets: <Sliders size={17} />,
  performance: <Gauge size={17} />,
  diagnostics: <Stethoscope size={17} />,
  activity: <Clock size={17} />,
  notifications: <Bell size={17} />,
  logs: <ScrollText size={17} />,
  updates: <Download size={17} />,
  settings: <Settings size={17} />,
};

const GROUP_ORDER: NavGroupId[] = ["main", "management", "system", "application"];

export interface SidebarProps {
  activeSection: NavSectionId;
  collapsed: boolean;
  appVersion?: string;
  onSelectSection: (section: NavSectionId) => void;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  collapsed,
  appVersion = "0.4.0",
  onSelectSection,
  onToggleCollapse,
}) => {
  return (
    <aside
      className={`dx-sidebar ${collapsed ? "dx-sidebar--collapsed" : ""}`.trim()}
      aria-label="Navegación principal"
    >
      <div className="dx-sidebar__brand">
        <div className="dx-brand-lockup">
          <div className="dx-brand-logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="30" height="30" fill="none">
              <rect
                x="1"
                y="1"
                width="30"
                height="30"
                rx="7"
                fill="#09090D"
                stroke="#2D263D"
                strokeWidth="1.5"
              />
              <path
                d="M7.5 9.5L19 22.5M19 9.5L7.5 22.5"
                stroke="#6424B8"
                strokeWidth="2.8"
                strokeLinecap="square"
              />
              <path
                d="M13 9.5L24.5 22.5"
                stroke="#8B35E8"
                strokeWidth="2.8"
                strokeLinecap="square"
              />
              <path
                d="M24.5 9.5L13 22.5"
                stroke="#FFFFFF"
                strokeWidth="1.9"
                strokeLinecap="square"
              />
            </svg>
          </div>
          {!collapsed && (
            <div className="dx-brand-text">
              <span className="dx-brand-name">Doble X</span>
              <span className="dx-brand-sub">Manager</span>
            </div>
          )}
        </div>

        {!collapsed && (
          <Button
            variant="ghost"
            iconOnly
            aria-label="Contraer barra lateral"
            onClick={onToggleCollapse}
            leftIcon={<ChevronLeft size={16} />}
          />
        )}
      </div>

      <nav className="dx-sidebar__nav">
        {GROUP_ORDER.map((groupId) => {
          const items = NAV_ITEMS.filter((item) => item.group === groupId);
          return (
            <div key={groupId} className="dx-nav-group">
              {!collapsed && (
                <div className="dx-nav-group__label">{NAV_GROUP_LABELS[groupId]}</div>
              )}
              {items.map((item) => {
                const isActive = item.id === activeSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    aria-current={isActive ? "page" : undefined}
                    className={`dx-nav-item ${isActive ? "dx-nav-item--active" : ""}`.trim()}
                    onClick={() => onSelectSection(item.id)}
                  >
                    <span className="dx-nav-item__icon" aria-hidden="true">
                      {SECTION_ICONS[item.id]}
                    </span>
                    {!collapsed && <span className="dx-nav-item__label">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="dx-sidebar__footer">
        {!collapsed ? (
          <div className="dx-sidebar__meta">
            <span className="dx-sidebar__version">v{appVersion}</span>
            <span className="dx-sidebar__phase">Phase 3 Suite</span>
          </div>
        ) : (
          <Button
            variant="ghost"
            iconOnly
            aria-label="Expandir barra lateral"
            onClick={onToggleCollapse}
            leftIcon={<ChevronRight size={16} />}
          />
        )}
      </div>
    </aside>
  );
};
