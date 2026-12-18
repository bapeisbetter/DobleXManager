import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, Settings, User } from "lucide-react";
import { getNavItemById, NAV_ITEMS } from "@/app/navigation";
import type { BackendMode } from "@/types/backend";
import type { NavSectionId } from "@/types/navigation";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Tooltip } from "./Tooltip";

export interface HeaderProps {
  activeSection: NavSectionId;
  searchQuery: string;
  backendMode: BackendMode;
  databaseReady: boolean;
  activeInstances: number;
  onSearchChange: (value: string) => void;
  onNavigate: (section: NavSectionId) => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSection,
  searchQuery,
  backendMode,
  databaseReady,
  activeInstances,
  onSearchChange,
  onNavigate,
}) => {
  const current = getNavItemById(activeSection);
  const [resultsOpen, setResultsOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  const matchingSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [searchQuery]);

  const showResults = resultsOpen && matchingSections.length > 0;

  useEffect(() => {
    if (!showResults) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setResultsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setResultsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showResults]);

  const statusBadge = useMemo(() => {
    if (backendMode === "tauri" && databaseReady) {
      return {
        variant: "success" as const,
        label:
          activeInstances > 0
            ? `Operativo · ${activeInstances} activa(s)`
            : "Backend operativo",
      };
    }
    if (backendMode === "standalone") {
      return {
        variant: "warning" as const,
        label: "Vista previa web",
      };
    }
    return {
      variant: "danger" as const,
      label: "Sin conexión IPC",
    };
  }, [activeInstances, backendMode, databaseReady]);

  return (
    <header className="dx-header">
      <div className="dx-header__left">
        <h1 className="dx-header__title">{current.title}</h1>
        <p className="dx-header__subtitle">{current.subtitle}</p>
      </div>

      <div className="dx-header__right">
        <div ref={searchContainerRef} className="dx-header__search">
          <Input
            type="search"
            value={searchQuery}
            onFocus={() => setResultsOpen(true)}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setResultsOpen(true);
            }}
            placeholder="Ir a sección..."
            aria-label="Buscar sección"
            leftIcon={<Search size={14} />}
            clearable
            clearLabel="Limpiar búsqueda"
            onClear={() => {
              onSearchChange("");
              setResultsOpen(false);
            }}
          />
          {showResults && (
            <div
              className="dx-header__search-results"
              role="listbox"
              aria-label="Resultados de navegación"
            >
              {matchingSections.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={item.id === activeSection}
                  className="dx-header__search-option"
                  onClick={() => {
                    onNavigate(item.id);
                    onSearchChange("");
                    setResultsOpen(false);
                  }}
                >
                  <span>{item.label}</span>
                  <Badge variant={item.phaseStatus === "phase-1" ? "accent" : "neutral"}>
                    {item.plannedPhase ?? "Activo"}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </div>

        <Badge variant={statusBadge.variant} dot>
          {statusBadge.label}
        </Badge>

        <Tooltip content="Configuración" position="bottom">
          <Button
            variant={activeSection === "settings" ? "secondary" : "ghost"}
            iconOnly
            aria-label="Abrir configuración"
            onClick={() => onNavigate("settings")}
            leftIcon={<Settings size={16} />}
          />
        </Tooltip>

        <div className="dx-header__profile" aria-label="Perfil local">
          <span className="dx-header__avatar" aria-hidden="true">
            <User size={14} />
          </span>
          <span className="dx-header__user-label">Perfil local</span>
        </div>
      </div>
    </header>
  );
};
