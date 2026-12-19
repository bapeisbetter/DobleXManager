import React, { useMemo, useState } from "react";
import {
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Modal,
} from "@/components";
import { useAccounts, useAppShell } from "@/hooks/useAppStore";

export const AccountsPage: React.FC = () => {
  const { searchQuery } = useAppShell();
  const {
    accounts,
    accountGroups,
    lookupPublicUser,
    createAccount,
    deleteAccount,
    bulkAssignGroup,
    bulkDeleteAccounts,
    createGroup,
    deleteGroup,
  } = useAccounts();

  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"username" | "recent">("username");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkGroupTarget, setBulkGroupTarget] = useState<string>("");

  const [showAddAccount, setShowAddAccount] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [robloxUserId, setRobloxUserId] = useState<number | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [accountGroupId, setAccountGroupId] = useState("");
  const [notes, setNotes] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [showAddGroup, setShowAddGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupColor, setGroupColor] = useState("#8B35E8");

  const groupMap = useMemo(() => {
    const map = new Map<string, (typeof accountGroups)[number]>();
    for (const g of accountGroups) map.set(g.id, g);
    return map;
  }, [accountGroups]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = accounts.filter((acc) => {
      if (groupFilter === "none" && acc.groupId !== null) return false;
      if (groupFilter !== "all" && groupFilter !== "none" && acc.groupId !== groupFilter) {
        return false;
      }
      if (!q) return true;
      return (
        acc.username.toLowerCase().includes(q) ||
        (acc.displayName ?? "").toLowerCase().includes(q) ||
        (acc.notes ?? "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      sortBy === "username"
        ? a.username.localeCompare(b.username)
        : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [accounts, groupFilter, searchQuery, sortBy]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleLookup = async () => {
    if (!username.trim()) return;
    setLookingUp(true);
    setLookupError(null);
    try {
      const pub = await lookupPublicUser(username.trim());
      setUsername(pub.username);
      setDisplayName(pub.displayName);
      setRobloxUserId(pub.userId);
      setAvatarUrl(pub.avatarUrl);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : String(err));
    } finally {
      setLookingUp(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    await createAccount({
      username: username.trim(),
      displayName: displayName.trim() || null,
      robloxUserId,
      avatarUrl,
      groupId: accountGroupId || null,
      notes: notes.trim() || null,
    });
    setUsername("");
    setDisplayName("");
    setRobloxUserId(null);
    setAvatarUrl(null);
    setAccountGroupId("");
    setNotes("");
    setShowAddAccount(false);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    await createGroup(groupName.trim(), groupColor);
    setGroupName("");
    setShowAddGroup(false);
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-security-callout">
        <ShieldCheck size={16} color="#22C55E" />
        <span>
          <strong>Modo de perfiles seguro:</strong> DobleXManager no captura ni almacena cookies{" "}
          <code>.ROBLOSECURITY</code> ni contraseñas. Solo guarda perfiles locales y consulta datos
          públicos oficiales de Roblox.
        </span>
      </div>

      <div className="dx-toolbar">
        <div className="dx-inline-actions">
          <select
            aria-label="Filtrar por grupo"
            className="dx-select"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
          >
            <option value="all">Todos los grupos ({accounts.length})</option>
            <option value="none">Sin grupo</option>
            {accountGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Ordenar perfiles"
            className="dx-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "username" | "recent")}
          >
            <option value="username">Orden: Nombre A–Z</option>
            <option value="recent">Orden: Recientes</option>
          </select>

          <Button
            variant={viewMode === "cards" ? "primary" : "ghost"}
            size="sm"
            aria-label="Vista en tarjetas"
            leftIcon={<LayoutGrid size={14} />}
            onClick={() => setViewMode("cards")}
          >
            Tarjetas
          </Button>
          <Button
            variant={viewMode === "list" ? "primary" : "ghost"}
            size="sm"
            aria-label="Vista en lista"
            leftIcon={<List size={14} />}
            onClick={() => setViewMode("list")}
          >
            Lista
          </Button>
        </div>

        <div className="dx-inline-actions">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FolderPlus size={14} />}
            onClick={() => setShowAddGroup(true)}
          >
            Nuevo grupo
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus size={14} />}
            onClick={() => setShowAddAccount(true)}
          >
            Agregar perfil
          </Button>
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="dx-bulk-bar">
          <span>
            <strong>{selectedIds.length}</strong> perfil(es) seleccionado(s)
          </span>
          <div className="dx-inline-actions">
            <select
              aria-label="Grupo destino para acción masiva"
              className="dx-select"
              value={bulkGroupTarget}
              onChange={(e) => setBulkGroupTarget(e.target.value)}
            >
              <option value="">Quitar grupo</option>
              {accountGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  Asignar a: {g.name}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void bulkAssignGroup(selectedIds, bulkGroupTarget || null);
                setSelectedIds([]);
              }}
            >
              Aplicar grupo
            </Button>
            <Button
              variant="danger"
              size="sm"
              leftIcon={<Trash2 size={13} />}
              onClick={() => {
                void bulkDeleteAccounts(selectedIds);
                setSelectedIds([]);
              }}
            >
              Eliminar seleccionados
            </Button>
          </div>
        </div>
      )}

      {accountGroups.length > 0 && (
        <div className="dx-chip-row">
          {accountGroups.map((g) => (
            <span key={g.id} className="dx-group-pill" style={{ borderColor: g.colorHex }}>
              <span className="dx-group-dot" style={{ backgroundColor: g.colorHex }} />
              {g.name}
              <button
                type="button"
                className="dx-group-pill__del"
                aria-label={`Eliminar grupo ${g.name}`}
                onClick={() => void deleteGroup(g.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<Users size={26} />}
              title="Sin perfiles registrados"
              description="Agrega perfiles de Roblox para organizarlos por grupos, notas y consulta de datos públicos."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus size={14} />}
                  onClick={() => setShowAddAccount(true)}
                >
                  Crear primer perfil
                </Button>
              }
            />
          </CardBody>
        </Card>
      ) : viewMode === "cards" ? (
        <div className="dx-card-grid">
          {filtered.map((acc) => {
            const grp = acc.groupId ? groupMap.get(acc.groupId) : undefined;
            const checked = selectedIds.includes(acc.id);
            return (
              <Card key={acc.id}>
                <CardBody>
                  <div className="dx-account-card">
                    <div className="dx-account-card__top">
                      <label className="dx-checkbox-inline">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(acc.id)}
                        />
                        <strong>{acc.displayName || acc.username}</strong>
                      </label>
                      <Badge variant={acc.status === "active" ? "success" : "neutral"}>
                        {acc.status}
                      </Badge>
                    </div>
                    <div className="dx-cell-sub">
                      @{acc.username}
                      {acc.robloxUserId ? ` · ID ${acc.robloxUserId}` : ""}
                    </div>
                    {grp && (
                      <div className="dx-account-card__tags">
                        <span className="dx-group-pill" style={{ borderColor: grp.colorHex }}>
                          <span className="dx-group-dot" style={{ backgroundColor: grp.colorHex }} />
                          {grp.name}
                        </span>
                      </div>
                    )}
                    {acc.notes && <p className="dx-account-card__notes">{acc.notes}</p>}
                    <div className="dx-account-card__footer">
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Trash2 size={13} />}
                        onClick={() => void deleteAccount(acc.id)}
                      >
                        Eliminar
                      </Button>
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardHeader title="Lista de Perfiles" subtitle={`${filtered.length} perfil(es)`} />
          <CardBody>
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>Sel</th>
                    <th>Usuario</th>
                    <th>Grupo</th>
                    <th>Estado</th>
                    <th>Notas</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((acc) => {
                    const grp = acc.groupId ? groupMap.get(acc.groupId) : undefined;
                    return (
                      <tr key={acc.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(acc.id)}
                            onChange={() => toggleSelect(acc.id)}
                          />
                        </td>
                        <td>
                          <strong>{acc.displayName || acc.username}</strong>
                          <div className="dx-cell-sub">@{acc.username}</div>
                        </td>
                        <td>{grp ? grp.name : "Sin grupo"}</td>
                        <td>
                          <Badge variant={acc.status === "active" ? "success" : "neutral"}>
                            {acc.status}
                          </Badge>
                        </td>
                        <td>{acc.notes || "—"}</td>
                        <td>
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Trash2 size={13} />}
                            onClick={() => void deleteAccount(acc.id)}
                          >
                            Eliminar
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <Modal
        open={showAddAccount}
        title="Agregar perfil de cuenta"
        onClose={() => setShowAddAccount(false)}
      >
        <form className="dx-form-stack" onSubmit={(e) => void handleCreateAccount(e)}>
          <div className="dx-inline-field">
            <Input
              label="Nombre de usuario Roblox"
              placeholder="Ej. Builderman"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={lookingUp}
              leftIcon={<Search size={13} />}
              onClick={() => void handleLookup()}
            >
              Consultar API pública
            </Button>
          </div>
          {lookupError && <div className="dx-form-error">{lookupError}</div>}
          {robloxUserId && (
            <div className="dx-form-hint">
              Perfil público verificado: ID <strong>{robloxUserId}</strong> ({displayName})
            </div>
          )}

          <Input
            label="Nombre visible (opcional)"
            placeholder="Alias o Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />

          <label className="dx-field-label">
            Grupo
            <select
              className="dx-select"
              value={accountGroupId}
              onChange={(e) => setAccountGroupId(e.target.value)}
            >
              <option value="">Sin grupo</option>
              {accountGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>

          <Input
            label="Notas locales"
            placeholder="Etiqueta, rol o propósito del perfil"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="dx-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setShowAddAccount(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Guardar perfil
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={showAddGroup}
        title="Crear grupo de perfiles"
        onClose={() => setShowAddGroup(false)}
      >
        <form className="dx-form-stack" onSubmit={(e) => void handleCreateGroup(e)}>
          <Input
            label="Nombre del grupo"
            placeholder="Ej. Principales"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            required
          />
          <label className="dx-field-label">
            Color identificador
            <input
              type="color"
              value={groupColor}
              onChange={(e) => setGroupColor(e.target.value)}
              style={{ width: 64, height: 34, borderRadius: 6, border: "1px solid var(--border-subtle)" }}
            />
          </label>
          <div className="dx-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setShowAddGroup(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Crear grupo
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
