import React, { useMemo, useState } from "react";
import { Download, RefreshCw, ScrollText, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState } from "@/components";
import { useAppShell, useLogs } from "@/hooks/useAppStore";

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const LogsPage: React.FC = () => {
  const { searchQuery } = useAppShell();
  const { logs, logsLoading, logLevelFilter, setLogLevelFilter, refreshLogs, clearLogs } = useLogs();
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) set.add(l.category);
    return Array.from(set).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logLevelFilter !== "all" && entry.level !== logLevelFilter) return false;
      if (categoryFilter !== "all" && entry.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.level.toLowerCase().includes(q)
      );
    });
  }, [logs, logLevelFilter, categoryFilter, searchQuery]);

  const exportJson = () => {
    downloadFile(
      `doblexmanager-logs-${Date.now()}.json`,
      JSON.stringify(filtered, null, 2),
      "application/json",
    );
  };

  const exportCsv = () => {
    const header = "id,level,category,createdAt,message";
    const rows = filtered.map((l) => {
      const safeMsg = `"${l.message.replace(/"/g, '""')}"`;
      return `${l.id},${l.level},${l.category},${l.createdAt},${safeMsg}`;
    });
    downloadFile(
      `doblexmanager-logs-${Date.now()}.csv`,
      [header, ...rows].join("\n"),
      "text/csv;charset=utf-8",
    );
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-toolbar">
        <div className="dx-inline-actions">
          {(["all", "info", "warn", "error"] as const).map((lvl) => (
            <Button
              key={lvl}
              variant={logLevelFilter === lvl ? "primary" : "secondary"}
              size="sm"
              onClick={() => {
                setLogLevelFilter(lvl);
                void refreshLogs(lvl);
              }}
            >
              {lvl === "all" ? "Todos" : lvl.toUpperCase()}
            </Button>
          ))}

          <select
            aria-label="Filtrar por categoría"
            className="dx-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="dx-inline-actions">
          <Button
            variant="secondary"
            size="sm"
            loading={logsLoading}
            leftIcon={<RefreshCw size={13} />}
            onClick={() => void refreshLogs()}
          >
            Actualizar
          </Button>
          <Button variant="secondary" size="sm" leftIcon={<Download size={13} />} onClick={exportJson}>
            JSON
          </Button>
          <Button variant="secondary" size="sm" leftIcon={<Download size={13} />} onClick={exportCsv}>
            CSV
          </Button>
          <Button
            variant="danger"
            size="sm"
            leftIcon={<Trash2 size={13} />}
            onClick={() => void clearLogs()}
          >
            Limpiar
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Registro de Actividad Persistente"
          subtitle={`${filtered.length} evento(s) mostrados · Sanitización automática activa`}
        />
        <CardBody>
          {filtered.length === 0 ? (
            <EmptyState
              icon={<ScrollText size={26} />}
              title="Sin registros que coincidan"
              description="Ajusta los filtros de nivel o categoría para ver más eventos."
            />
          ) : (
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Nivel</th>
                    <th>Categoría</th>
                    <th>Mensaje</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {new Date(entry.createdAt).toLocaleString()}
                      </td>
                      <td>
                        <Badge
                          variant={
                            entry.level === "error"
                              ? "danger"
                              : entry.level === "warn"
                                ? "warning"
                                : "info"
                          }
                        >
                          {entry.level}
                        </Badge>
                      </td>
                      <td>
                        <Badge variant="neutral">{entry.category}</Badge>
                      </td>
                      <td>{entry.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
};
