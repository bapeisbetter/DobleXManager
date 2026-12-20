import React, { useMemo, useState } from "react";
import { Edit3, FolderKanban, Plus, Trash2, Users } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Modal } from "@/components";
import { useAccounts } from "@/stores/AccountsStore";
import type { AccountGroup } from "@/types/backend";

const ICON_OPTIONS = ["folder", "star", "shield", "code", "gamepad", "users", "briefcase", "flask"];
const COLOR_PRESETS = ["#7C3AED", "#2563EB", "#10B981", "#F59E0B", "#EF4444", "#EC4899", "#06B6D4"];

export const GroupsPage: React.FC = () => {
  const {
    accounts,
    accountGroups,
    groupMetaMap,
    createGroup,
    updateGroupExtended,
    deleteGroupWithReassignment,
  } = useAccounts();

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#7C3AED");
  const [newDesc, setNewDesc] = useState("");
  const [newIcon, setNewIcon] = useState("folder");

  const [editing, setEditing] = useState<AccountGroup | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("#7C3AED");
  const [editDesc, setEditDesc] = useState("");
  const [editIcon, setEditIcon] = useState("folder");
  const [editOrder, setEditOrder] = useState("0");

  const [deleting, setDeleting] = useState<AccountGroup | null>(null);
  const [reassignTarget, setReassignTarget] = useState("");

  const countsByGroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const acc of accounts) {
      if (acc.groupId) map.set(acc.groupId, (map.get(acc.groupId) ?? 0) + 1);
    }
    return map;
  }, [accounts]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await createGroup(newName.trim(), newColor);
    if (newDesc.trim() || newIcon !== "folder") {
      await updateGroupExtended({
        id: created.id,
        name: created.name,
        colorHex: newColor,
        description: newDesc.trim() || null,
        icon: newIcon,
        sortOrder: accountGroups.length,
      });
    }
    setNewName("");
    setNewDesc("");
    setNewIcon("folder");
  };

  const openEdit = (grp: AccountGroup) => {
    const meta = groupMetaMap[grp.id];
    setEditing(grp);
    setEditName(grp.name);
    setEditColor(grp.colorHex);
    setEditDesc(meta?.description ?? "");
    setEditIcon(meta?.icon ?? "folder");
    setEditOrder(String(grp.sortOrder));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    await updateGroupExtended({
      id: editing.id,
      name: editName.trim(),
      colorHex: editColor,
      description: editDesc.trim() || null,
      icon: editIcon,
      sortOrder: Number(editOrder) || 0,
    });
    setEditing(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    await deleteGroupWithReassignment(deleting.id, reassignTarget || null);
    setDeleting(null);
    setReassignTarget("");
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Crear grupo de cuentas"
          subtitle="Organiza perfiles con colores, íconos, descripciones y orden personalizado."
        />
        <CardBody>
          <form onSubmit={handleCreate} className="dx-toolbar">
            <Input
              placeholder="Ej. Personal, Testing, Development..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
            <Input
              placeholder="Descripción breve (opcional)"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
            <select
              className="dx-select"
              value={newIcon}
              onChange={(e) => setNewIcon(e.target.value)}
              aria-label="Ícono del grupo"
            >
              {ICON_OPTIONS.map((ic) => (
                <option key={ic} value={ic}>
                  Ícono: {ic}
                </option>
              ))}
            </select>
            <div className="dx-color-row">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  className={`dx-color-dot ${newColor === c ? "dx-color-dot--active" : ""}`}
                  style={{ background: c }}
                  onClick={() => setNewColor(c)}
                />
              ))}
            </div>
            <Button type="submit" variant="primary" leftIcon={<Plus size={14} />}>
              Crear grupo
            </Button>
          </form>
        </CardBody>
      </Card>

      {accountGroups.length === 0 ? (
        <EmptyState
          icon={<FolderKanban size={28} />}
          title="No hay grupos creados"
          description="Crea grupos para organizar tus perfiles locales y cuentas autorizadas."
        />
      ) : (
        <div className="dx-accounts-grid">
          {accountGroups.map((grp) => {
            const meta = groupMetaMap[grp.id];
            const count = countsByGroup.get(grp.id) ?? 0;
            return (
              <Card key={grp.id}>
                <CardBody>
                  <div className="dx-group-card__header">
                    <span
                      className="dx-group-swatch"
                      style={{ background: grp.colorHex }}
                      aria-hidden="true"
                    />
                    <div style={{ flex: 1 }}>
                      <strong>{grp.name}</strong>
                      <div className="dx-muted-text" style={{ fontSize: 12 }}>
                        Ícono: {meta?.icon ?? "folder"} · Orden: {grp.sortOrder}
                      </div>
                    </div>
                    <Badge variant="info">
                      <Users size={12} /> {count}
                    </Badge>
                  </div>
                  <p className="dx-muted-text" style={{ margin: "10px 0" }}>
                    {meta?.description || "Sin descripción"}
                  </p>
                  <div className="dx-inline-actions">
                    <Button size="sm" variant="secondary" leftIcon={<Edit3 size={13} />} onClick={() => openEdit(grp)}>
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Trash2 size={13} />}
                      onClick={() => {
                        setDeleting(grp);
                        setReassignTarget("");
                      }}
                    >
                      Eliminar
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(editing)} title="Editar grupo" onClose={() => setEditing(null)}>
        <form onSubmit={handleSaveEdit} className="dx-form-stack">
          <Input label="Nombre" value={editName} onChange={(e) => setEditName(e.target.value)} required />
          <Input label="Descripción" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
          <Input label="Orden" type="number" value={editOrder} onChange={(e) => setEditOrder(e.target.value)} />
          <label className="dx-field-label">
            Ícono
            <select className="dx-select" value={editIcon} onChange={(e) => setEditIcon(e.target.value)}>
              {ICON_OPTIONS.map((ic) => (
                <option key={ic} value={ic}>{ic}</option>
              ))}
            </select>
          </label>
          <Input label="Color Hex" value={editColor} onChange={(e) => setEditColor(e.target.value)} />
          <div className="dx-modal-actions">
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button type="submit" variant="primary">Guardar</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        title={deleting ? `Eliminar grupo "${deleting.name}"` : "Eliminar grupo"}
        onClose={() => setDeleting(null)}
      >
        <div className="dx-form-stack">
          <p className="dx-muted-text">
            Eliminar este grupo <strong>NO eliminará</strong> los perfiles asociados. Elige qué hacer con las cuentas asignadas:
          </p>
          <label className="dx-field-label">
            Reasignar cuentas a:
            <select
              className="dx-select"
              value={reassignTarget}
              onChange={(e) => setReassignTarget(e.target.value)}
            >
              <option value="">Dejar sin grupo</option>
              {accountGroups
                .filter((g) => g.id !== deleting?.id)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="dx-modal-actions">
            <Button variant="ghost" onClick={() => setDeleting(null)}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmDelete}>Confirmar eliminación</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
