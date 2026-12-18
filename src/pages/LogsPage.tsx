import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, ScrollText, Search, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dropdown,
  EmptyState,
  Input,
  Modal,
} from "@/components";
import { useAppStore } from "@/hooks/useAppStore";
import type { ActivityLevel } from "@/types/backend";

type LevelFilter = "all" | ActivityLevel;

const LEVEL_OPTIONS: Array<{ value: LevelFilter; label: string }> = [
  { value: "all", label: "Todos los niveles" },
  { value: "info", label: "Info" },
  { value: "warn", label: "Advertencia" },
  { value: "error", label: "Error" },
];

export const LogsPage: React.FC = () => {
  const { logs, activeLogLevel, refreshLogs, clearLogs } = useAppStore();
  const [levelFilter, setLevelFilter] = useState<LevelFilter>(activeLogLevel ?? "all");
  const [textFilter, setTextFilter] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    void refreshLogs(levelFilter === "all" ? undefined : levelFilter);
  }, [levelFilter, refreshLogs]);

  const filteredLogs = useMemo(() => {
    const q = textFilter.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== "all" && entry.level !== levelFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [logs, levelFilter, textFilter]);

  return (
    <>
      <Card>
        <CardHeader
          title="Registro de actividad local"
          subtitle="Eventos almacenados en SQLite con sanitización automática de contenido sensible"
        />
        <CardBody>
          <div className="dx-toolbar" style={{ marginBottom: 16 }}>
            <div className="dx-toolbar__group">
              <div style={{ width: 240 }}>
                <Input
                  value={textFilter}
                  onChange={(e) => setTextFilter(e.target.value)}
                  placeholder="Filtrar por mensaje o categoría..."
                  aria-label="Filtrar registros"
                  leftIcon={<Search size={14} />}
                  clearable
                  clearLabel="Limpiar filtro"
                  onClear={() => setTextFilter("")}
                />
              </div>
              <Dropdown
                ariaLabel="Filtrar por nivel"
                options={LEVEL_OPTIONS}
                value={levelFilter}
                onChange={(val) => setLevelFilter(val)}
              />
            </div>

            <div className="dx-toolbar__group">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void refreshLogs(levelFilter === "all" ? undefined : levelFilter)}
                leftIcon={<RefreshCw size={14} />}
              >
                Actualizar
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={logs.length === 0}
                onClick={() => setConfirmClearOpen(true)}
                leftIcon={<Trash2 size={14} />}
              >
                Limpiar historial
              </Button>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={<ScrollText size={20} />}
              title="No hay registros para mostrar"
              description="Cuando se ejecuten acciones del sistema o escaneos de procesos en la aplicación de escritorio, aparecerán aquí."
            />
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="dx-log-table">
                <thead>
                  <tr>
                    <th>Fecha / Hora</th>
                    <th>Nivel</th>
                    <th>Categoría</th>
                    <th>Mensaje</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="dx-mono">
                        {new Date(entry.createdAt).toLocaleString("es-MX")}
                      </td>
                      <td>
                        <Badge
                          variant={
                            entry.level === "error"
                              ? "danger"
                              : entry.level === "warn"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {entry.level}
                        </Badge>
                      </td>
                      <td className="dx-mono">{entry.category}</td>
                      <td className="selectable">{entry.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={confirmClearOpen}
        title="Confirmar limpieza de historial"
        onClose={() => setConfirmClearOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClearOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmClearOpen(false);
                void clearLogs();
              }}
            >
              Limpiar registros
            </Button>
          </>
        }
      >
        Esta acción eliminará los registros de actividad almacenados actualmente en la base de
        datos SQLite local.
      </Modal>
    </>
  );
};
