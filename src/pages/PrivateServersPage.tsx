import React, { useMemo, useState } from "react";
import { Pencil, Play, Plus, Server, Trash2 } from "lucide-react";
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
import { backendService, extractErrorMessage } from "@/services/tauriClient";
import type { PrivateServerRecord } from "@/types/backend";

export const PrivateServersPage: React.FC = () => {
  const {
    games,
    privateServers,
    searchQuery,
    refreshGamesData,
    openLaunchWithPreset,
    setActiveSection,
    pushNotification,
  } = useAppStore();

  const [gameFilter, setGameFilter] = useState<string>("all");

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<PrivateServerRecord | null>(null);
  const [formGameId, setFormGameId] = useState<string>("");
  const [formName, setFormName] = useState("");
  const [formCodeRef, setFormCodeRef] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Delete modal
  const [deletingServer, setDeletingServer] = useState<PrivateServerRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const gameFilterOptions = useMemo(
    () => [
      { value: "all", label: "Todas las experiencias" },
      ...games.map((g) => ({ value: g.id, label: g.name })),
    ],
    [games]
  );

  const gameFormOptions = useMemo(
    () => games.map((g) => ({ value: g.id, label: `${g.name} (${g.placeId})` })),
    [games]
  );

  const filteredServers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return privateServers.filter((ps) => {
      if (gameFilter !== "all" && ps.gameId !== gameFilter) return false;
      if (!q) return true;
      return (
        ps.name.toLowerCase().includes(q) ||
        (ps.gameName ?? "").toLowerCase().includes(q) ||
        (ps.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [privateServers, gameFilter, searchQuery]);

  const openCreateModal = () => {
    setEditingServer(null);
    setFormGameId(games[0]?.id ?? "");
    setFormName("");
    setFormCodeRef("");
    setFormNotes("");
    setModalOpen(true);
  };

  const openEditModal = (srv: PrivateServerRecord) => {
    setEditingServer(srv);
    setFormGameId(srv.gameId);
    setFormName(srv.name);
    setFormCodeRef(srv.accessCodeRef ?? "");
    setFormNotes(srv.notes ?? "");
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!formName.trim() || !formCodeRef.trim()) return;
    if (!editingServer && !formGameId) return;

    setIsSaving(true);
    try {
      if (editingServer) {
        await backendService.updatePrivateServer({
          id: editingServer.id,
          name: formName.trim(),
          accessCodeRef: formCodeRef.trim(),
          notes: formNotes.trim() || null,
        });
      } else {
        await backendService.createPrivateServer({
          gameId: formGameId,
          name: formName.trim(),
          accessCodeRef: formCodeRef.trim(),
          notes: formNotes.trim() || null,
        });
      }
      setModalOpen(false);
      await refreshGamesData();
      pushNotification({
        type: "success",
        title: editingServer ? "Servidor privado actualizado" : "Servidor privado creado",
        message: formName.trim(),
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al guardar servidor privado",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingServer) return;
    setIsDeleting(true);
    try {
      await backendService.deletePrivateServer(deletingServer.id);
      setDeletingServer(null);
      await refreshGamesData();
      pushNotification({
        type: "success",
        title: "Servidor privado eliminado",
        message: deletingServer.name,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al eliminar servidor privado",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader
          title="Servidores privados (VIP)"
          subtitle="Vincula códigos privateServerLinkCode o enlaces roblox.com/share a tus experiencias"
          action={
            <div className="dx-actions-row">
              <div style={{ minWidth: 210 }}>
                <Dropdown
                  ariaLabel="Filtrar por experiencia"
                  options={gameFilterOptions}
                  value={gameFilter}
                  onChange={setGameFilter}
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                disabled={games.length === 0}
                leftIcon={<Plus size={14} />}
                onClick={openCreateModal}
              >
                Nuevo servidor VIP
              </Button>
            </div>
          }
        />
        <CardBody>
          {games.length === 0 ? (
            <EmptyState
              icon={<Server size={22} />}
              title="Agrega primero una experiencia"
              description="Los servidores privados se vinculan a un juego guardado en el módulo Games."
              actions={
                <Button variant="secondary" size="sm" onClick={() => setActiveSection("games")}>
                  Ir a Games
                </Button>
              }
            />
          ) : filteredServers.length === 0 ? (
            <EmptyState
              icon={<Server size={22} />}
              title="Sin servidores privados registrados"
              description="Guarda tus enlaces VIP o códigos de acceso para lanzar múltiples cuentas directamente en el mismo servidor."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus size={14} />}
                  onClick={openCreateModal}
                >
                  Nuevo servidor VIP
                </Button>
              }
            />
          ) : (
            <div className="dx-table-scroll">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Servidor</th>
                    <th>Experiencia</th>
                    <th>Referencia</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredServers.map((srv) => (
                    <tr key={srv.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                          {srv.name}
                        </div>
                        {srv.notes && (
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            {srv.notes}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{srv.gameName ?? "Experiencia"}</div>
                        {srv.placeId && (
                          <div style={{ fontSize: 12, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                            Place {srv.placeId}
                          </div>
                        )}
                      </td>
                      <td>
                        <Badge variant="accent">
                          {srv.accessCodeRef?.includes("roblox.com/share")
                            ? "Share Link"
                            : "Link Code"}
                        </Badge>
                      </td>
                      <td>
                        <div className="dx-actions-row">
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<Play size={13} />}
                            onClick={() =>
                              openLaunchWithPreset({
                                gameId: srv.gameId,
                                placeId: srv.placeId ?? undefined,
                                gameName: srv.gameName ?? undefined,
                                privateServerId: srv.id,
                              })
                            }
                          >
                            Lanzar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar ${srv.name}`}
                            leftIcon={<Pencil size={13} />}
                            onClick={() => openEditModal(srv)}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar ${srv.name}`}
                            leftIcon={<Trash2 size={13} />}
                            onClick={() => setDeletingServer(srv)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingServer ? "Editar servidor privado" : "Nuevo servidor privado"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={isSaving}
              disabled={!formName.trim() || !formCodeRef.trim() || isSaving}
              onClick={() => void handleSave()}
            >
              Guardar servidor
            </Button>
          </>
        }
      >
        <div className="dx-form-stack">
          {!editingServer && (
            <div>
              <span style={{ display: "block", fontSize: 12.5, marginBottom: 6, color: "var(--text-secondary)" }}>
                Experiencia vinculada
              </span>
              <Dropdown
                ariaLabel="Experiencia vinculada"
                options={gameFormOptions}
                value={formGameId}
                onChange={setFormGameId}
              />
            </div>
          )}
          <Input
            label="Nombre del servidor"
            placeholder="Ej. VIP Farm Principal"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
          />
          <Input
            label="Enlace VIP o privateServerLinkCode"
            placeholder="https://www.roblox.com/share?code=...&type=Server o código numérico"
            value={formCodeRef}
            onChange={(e) => setFormCodeRef(e.target.value)}
          />
          <Input
            label="Notas (opcional)"
            placeholder="Ej. Servidor del clan"
            value={formNotes}
            onChange={(e) => setFormNotes(e.target.value)}
          />
        </div>
      </Modal>

      <Modal
        open={deletingServer !== null}
        onClose={() => setDeletingServer(null)}
        title="Eliminar servidor privado"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingServer(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={isDeleting}
              onClick={() => void handleDelete()}
            >
              Eliminar
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          ¿Eliminar el servidor privado <strong>{deletingServer?.name}</strong>?
        </p>
      </Modal>
    </>
  );
};
