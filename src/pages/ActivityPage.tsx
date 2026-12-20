import React, { useMemo, useState } from "react";
import { Clock, RefreshCw, Search } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input } from "@/components";
import { useLogs } from "@/stores/LogsStore";

export const ActivityPage: React.FC = () => {
  const { logs, refreshLogs } = useLogs();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const categories = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => set.add(l.category));
    return Array.from(set).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (category !== "all" && l.category !== category) return false;
      if (!q) return true;
      return (
        l.message.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q) ||
        l.level.toLowerCase().includes(q)
      );
    });
  }, [logs, search, category]);

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Activity Center"
          subtitle="Línea de tiempo cronológica de eventos de DobleXManager (cuentas, OAuth, lanzamientos, cierres, respaldos)."
          action={
            <Button size="sm" variant="secondary" leftIcon={<RefreshCw size={14} />} onClick={() => refreshLogs()}>
              Actualizar
            </Button>
          }
        />
        <CardBody>
          <div className="dx-toolbar">
            <Input
              placeholder="Buscar en la actividad..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search size={14} />}
            />
            <select className="dx-select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </CardBody>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Clock size={28} />}
          title="Sin actividad registrada"
          description="Las acciones realizadas en DobleXManager aparecerán ordenadas cronológicamente aquí."
        />
      ) : (
        <Card>
          <CardBody>
            <div className="dx-details-list">
              {filtered.slice(0, 100).map((item) => (
                <div key={item.id} className="dx-diagnostic-row">
                  <div>
                    <div className="dx-inline-actions">
                      <Badge
                        variant={
                          item.level === "error"
                            ? "danger"
                            : item.level === "warn"
                              ? "warning"
                              : "info"
                        }
                      >
                        {item.category}
                      </Badge>
                      <span>{item.message}</span>
                    </div>
                  </div>
                  <span className="dx-muted-text" style={{ fontSize: 12 }}>
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
};
