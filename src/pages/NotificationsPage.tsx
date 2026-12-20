import React, { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, CheckCheck, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState } from "@/components";
import * as api from "@/services/tauriClient";
import { useNotifications } from "@/stores/NotificationStore";
import { useSettings } from "@/stores/SettingsStore";
import type { StoredNotification } from "@/types/backend";

export const NotificationsPage: React.FC = () => {
  const { notifications: sessionToasts } = useNotifications();
  const { getPref, updatePreference } = useSettings();
  const [stored, setStored] = useState<StoredNotification[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("all");

  const mutedRaw = getPref("muted_notification_categories", "");
  const mutedCategories = useMemo(
    () => mutedRaw.split(",").map((s) => s.trim()).filter(Boolean),
    [mutedRaw],
  );

  const load = async () => {
    const list = await api.listStoredNotifications(150);
    setStored(list);
  };

  useEffect(() => {
    void load();
  }, []);

  const combined = useMemo(() => {
    const fromSession: StoredNotification[] = sessionToasts.map((t) => ({
      id: `session-${t.id}`,
      category: "system",
      level: t.type,
      title: t.title,
      message: t.message ?? "",
      isRead: false,
      createdAt: new Date(t.createdAt).toISOString(),
    }));
    const all = [...stored, ...fromSession];
    return all.filter((n) => (categoryFilter === "all" ? true : n.category === categoryFilter));
  }, [stored, sessionToasts, categoryFilter]);

  const toggleMute = async (cat: string) => {
    const next = mutedCategories.includes(cat)
      ? mutedCategories.filter((c) => c !== cat)
      : [...mutedCategories, cat];
    await updatePreference("muted_notification_categories", next.join(","));
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Notification Center"
          subtitle="Historial persistente de notificaciones por categoría con lectura y silencio selectivo."
          action={
            <div className="dx-inline-actions">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<CheckCheck size={14} />}
                onClick={async () => {
                  await api.markAllNotificationsRead();
                  await load();
                }}
              >
                Marcar todo leído
              </Button>
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Trash2 size={14} />}
                onClick={async () => {
                  await api.clearStoredNotifications();
                  await load();
                }}
              >
                Limpiar historial
              </Button>
            </div>
          }
        />
        <CardBody>
          <div className="dx-toolbar">
            <select
              className="dx-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">Todas las categorías</option>
              <option value="system">Sistema</option>
              <option value="oauth">OAuth / Cuentas</option>
              <option value="process">Procesos</option>
              <option value="backup">Respaldos</option>
            </select>
            {["system", "oauth", "process", "backup"].map((cat) => {
              const isMuted = mutedCategories.includes(cat);
              return (
                <Button
                  key={cat}
                  size="sm"
                  variant={isMuted ? "danger" : "ghost"}
                  leftIcon={isMuted ? <BellOff size={13} /> : <Bell size={13} />}
                  onClick={() => toggleMute(cat)}
                >
                  {isMuted ? `Silenciada: ${cat}` : `Silenciar ${cat}`}
                </Button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {combined.length === 0 ? (
        <EmptyState
          icon={<Bell size={28} />}
          title="Sin notificaciones registradas"
          description="Las alertas operativas, respaldos y eventos OAuth aparecerán aquí."
        />
      ) : (
        <Card>
          <CardBody>
            <div className="dx-details-list">
              {combined.map((n) => (
                <div key={n.id} className="dx-diagnostic-row">
                  <div>
                    <div className="dx-inline-actions">
                      <Badge
                        variant={
                          n.level === "error"
                            ? "danger"
                            : n.level === "warning"
                              ? "warning"
                              : n.level === "success"
                                ? "success"
                                : "info"
                        }
                      >
                        {n.category}
                      </Badge>
                      <strong>{n.title}</strong>
                      {!n.isRead && <Badge variant="accent">Nueva</Badge>}
                    </div>
                    <div className="dx-muted-text" style={{ fontSize: 13, marginTop: 4 }}>
                      {n.message}
                    </div>
                  </div>
                  <div className="dx-inline-actions">
                    <span className="dx-muted-text" style={{ fontSize: 12 }}>
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                    {!n.id.startsWith("session-") && !n.isRead && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await api.markNotificationRead(n.id, true);
                          await load();
                        }}
                      >
                        Leer
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
};
