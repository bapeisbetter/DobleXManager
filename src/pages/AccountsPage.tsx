import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckSquare,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  KeyRound,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  Unlink,
  UserCheck,
  Users,
} from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Modal } from "@/components";
import { useAccounts } from "@/stores/AccountsStore";
import { useAppShell } from "@/hooks/useAppStore";
import type { AccountExtendedMeta, AccountRecord } from "@/types/backend";

const OAUTH_STATE_LABELS: Record<
  string,
  { label: string; variant: "neutral" | "info" | "success" | "warning" | "danger" | "accent" }
> = {
  local_only: { label: "Solo perfil local", variant: "neutral" },
  authorization_pending: { label: "Autorización pendiente", variant: "info" },
  authorized: { label: "Autorizado (OAuth 2.0)", variant: "success" },
  expired: { label: "Token expirado", variant: "warning" },
  revoked: { label: "Revocado", variant: "neutral" },
  authorization_error: { label: "Error de autorización", variant: "danger" },
  disconnected: { label: "Desconectado", variant: "neutral" },
};

const DEFAULT_META: Omit<AccountExtendedMeta, "accountId"> = {
  profileUrl: null,
  tags: [],
  isFavorite: false,
  oauthState: "local_only",
  oauthScopes: null,
  oauthExpiresAt: null,
  oauthSubject: null,
  accountCreatedAt: null,
  oauthLastError: null,
};

export const AccountsPage: React.FC = () => {
  const { setActiveSection } = useAppShell();
  const {
    accounts,
    accountGroups,
    accountMetaMap,
    oauthConfig,
    lookupPublicUser,
    createAccount,
    updateAccount,
    updateAccountMeta,
    startOAuthLink,
    refreshAccountOAuth,
    revokeAccountOAuth,
    deleteAccount,
    bulkAssignGroup,
    bulkDeleteAccounts,
  } = useAccounts();

  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [authFilter, setAuthFilter] = useState("all");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sortBy, setSortBy] = useState<"username" | "recent" | "favorites">("username");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkGroupId, setBulkGroupId] = useState("");
  const [bulkTagInput, setBulkTagInput] = useState("");

  // Create / Lookup modal
  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [robloxUserId, setRobloxUserId] = useState<number | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [groupId, setGroupId] = useState("");
  const [notes, setNotes] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupFeedback, setLookupFeedback] = useState<string | null>(null);

  // Details & Edit modal
  const [detailsAccount, setDetailsAccount] = useState<AccountRecord | null>(null);
  const [editAccount, setEditAccount] = useState<AccountRecord | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editGroupId, setEditGroupId] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editTags, setEditTags] = useState("");
  const [oauthBusyId, setOAuthBusyId] = useState<string | null>(null);
  const [quickAddUsername, setQuickAddUsername] = useState("");
  const [quickAddBusy, setQuickAddBusy] = useState(false);

  const handleQuickAddByUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickAddUsername.trim().replace(/^@+/, "");
    if (!clean) return;
    setQuickAddBusy(true);
    try {
      let resolvedUsername = clean;
      let resolvedDisplay: string | null = null;
      let resolvedId: number | null = null;
      let resolvedAvatar: string | null = null;
      try {
        const pub = await lookupPublicUser(clean);
        resolvedUsername = pub.username || clean;
        resolvedDisplay = pub.displayName || null;
        resolvedId = pub.userId || null;
        resolvedAvatar = pub.avatarUrl || null;
      } catch {
        // Fallback to local-only profile if offline
      }
      await createAccount({
        username: resolvedUsername,
        displayName: resolvedDisplay,
        robloxUserId: resolvedId,
        avatarUrl: resolvedAvatar,
      });
      setQuickAddUsername("");
    } finally {
      setQuickAddBusy(false);
    }
  };

  const getMeta = (id: string): AccountExtendedMeta =>
    accountMetaMap[id] ?? { accountId: id, ...DEFAULT_META };

  const groupMap = useMemo(
    () => new Map(accountGroups.map((g) => [g.id, g])),
    [accountGroups],
  );

  // Duplicate detection (by lowercase username or robloxUserId)
  const duplicateAlerts = useMemo(() => {
    const byUser = new Map<string, number>();
    const byId = new Map<number, number>();
    for (const acc of accounts) {
      const k = acc.username.trim().toLowerCase();
      byUser.set(k, (byUser.get(k) ?? 0) + 1);
      if (acc.robloxUserId) {
        byId.set(acc.robloxUserId, (byId.get(acc.robloxUserId) ?? 0) + 1);
      }
    }
    const dups: string[] = [];
    byUser.forEach((c, k) => {
      if (c > 1) dups.push(`@${k} (${c})`);
    });
    byId.forEach((c, id) => {
      if (c > 1) dups.push(`UserID ${id} (${c})`);
    });
    return dups;
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts
      .filter((acc) => {
        const meta = getMeta(acc.id);
        if (groupFilter === "none" && acc.groupId) return false;
        if (groupFilter !== "all" && groupFilter !== "none" && acc.groupId !== groupFilter) {
          return false;
        }
        if (authFilter !== "all" && meta.oauthState !== authFilter) return false;
        if (onlyFavorites && !meta.isFavorite) return false;
        if (!q) return true;
        return (
          acc.username.toLowerCase().includes(q) ||
          (acc.displayName ?? "").toLowerCase().includes(q) ||
          (acc.notes ?? "").toLowerCase().includes(q) ||
          String(acc.robloxUserId ?? "").includes(q) ||
          meta.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const ma = getMeta(a.id);
        const mb = getMeta(b.id);
        if (sortBy === "favorites") {
          if (ma.isFavorite !== mb.isFavorite) return ma.isFavorite ? -1 : 1;
        }
        if (sortBy === "recent") {
          return (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
        }
        return a.username.localeCompare(b.username);
      });
  }, [accounts, accountMetaMap, search, groupFilter, authFilter, onlyFavorites, sortBy]);

  const authorizedCount = useMemo(
    () => accounts.filter((a) => getMeta(a.id).oauthState === "authorized").length,
    [accounts, accountMetaMap],
  );

  const handleLookup = async () => {
    if (!username.trim()) return;
    setLookingUp(true);
    setLookupFeedback(null);
    try {
      const pub = await lookupPublicUser(username.trim());
      setUsername(pub.username);
      setDisplayName(pub.displayName);
      setRobloxUserId(pub.userId);
      setAvatarUrl(pub.avatarUrl);
      setLookupFeedback(`Perfil público verificado: ${pub.displayName} (ID ${pub.userId})`);
    } catch (err) {
      setLookupFeedback(`No se pudo consultar Roblox público: ${String(err)}`);
    } finally {
      setLookingUp(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    const created = await createAccount({
      username: username.trim(),
      displayName: displayName.trim() || null,
      robloxUserId,
      avatarUrl,
      groupId: groupId || null,
      notes: notes.trim() || null,
    });
    const parsedTags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (parsedTags.length > 0 || robloxUserId) {
      await updateAccountMeta({
        accountId: created.id,
        tags: parsedTags,
        profileUrl: robloxUserId ? `https://www.roblox.com/users/${robloxUserId}/profile` : null,
      });
    }
    setCreateOpen(false);
    setUsername("");
    setDisplayName("");
    setRobloxUserId(null);
    setAvatarUrl(null);
    setGroupId("");
    setNotes("");
    setTagsInput("");
    setLookupFeedback(null);
  };

  const openEdit = (acc: AccountRecord) => {
    const meta = getMeta(acc.id);
    setEditAccount(acc);
    setEditDisplayName(acc.displayName ?? "");
    setEditGroupId(acc.groupId ?? "");
    setEditNotes(acc.notes ?? "");
    setEditTags(meta.tags.join(", "));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAccount) return;
    await updateAccount({
      id: editAccount.id,
      displayName: editDisplayName.trim() || null,
      groupId: editGroupId || null,
      notes: editNotes.trim() || null,
    });
    await updateAccountMeta({
      accountId: editAccount.id,
      tags: editTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditAccount(null);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredAccounts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredAccounts.map((a) => a.id));
    }
  };

  const handleExportNonSensitiveJson = () => {
    const target = selectedIds.length
      ? accounts.filter((a) => selectedIds.includes(a.id))
      : filteredAccounts;
    const payload = {
      exportedAt: new Date().toISOString(),
      schema: "doblexmanager-accounts-v1-non-sensitive",
      notice: "Exportación saneada: sin tokens OAuth, sin cookies y sin secretos.",
      accounts: target.map((a) => {
        const m = getMeta(a.id);
        return {
          username: a.username,
          displayName: a.displayName,
          robloxUserId: a.robloxUserId,
          profileUrl:
            m.profileUrl ??
            (a.robloxUserId ? `https://www.roblox.com/users/${a.robloxUserId}/profile` : null),
          group: a.groupId ? groupMap.get(a.groupId)?.name ?? null : null,
          tags: m.tags,
          isFavorite: m.isFavorite,
          oauthState: m.oauthState,
          notes: a.notes,
        };
      }),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doblex-accounts-sanitized-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkTag = async () => {
    const tag = bulkTagInput.trim();
    if (!tag || selectedIds.length === 0) return;
    for (const id of selectedIds) {
      const m = getMeta(id);
      if (!m.tags.includes(tag)) {
        await updateAccountMeta({ accountId: id, tags: [...m.tags, tag] });
      }
    }
    setBulkTagInput("");
  };

  const handleOAuthStart = async (accountId: string) => {
    setOAuthBusyId(accountId);
    try {
      await startOAuthLink(accountId);
    } finally {
      setOAuthBusyId(null);
    }
  };

  const handleOAuthRefresh = async (accountId: string) => {
    setOAuthBusyId(accountId);
    try {
      await refreshAccountOAuth(accountId);
    } finally {
      setOAuthBusyId(null);
    }
  };

  const handleOAuthRevoke = async (accountId: string) => {
    setOAuthBusyId(accountId);
    try {
      await revokeAccountOAuth(accountId);
    } finally {
      setOAuthBusyId(null);
    }
  };

  return (
    <div className="dx-page">
      {/* OAuth 2.0 Status & Transparency Banner */}
      <Card>
        <CardHeader
          title="Account Center & Autorización Oficial Roblox OAuth 2.0 (PKCE)"
          subtitle="Diferencia clara entre perfil local, autorización OAuth en DobleXManager y sesión del cliente Roblox Player."
          action={
            <div className="dx-inline-actions">
              <Button variant="secondary" size="sm" onClick={() => setActiveSection("groups")}>
                Gestionar Grupos ({accountGroups.length})
              </Button>
              <Button variant="secondary" size="sm" leftIcon={<Download size={14} />} onClick={handleExportNonSensitiveJson}>
                Exportar JSON
              </Button>
              <Button variant="primary" size="sm" leftIcon={<Plus size={14} />} onClick={() => setCreateOpen(true)}>
                Nuevo perfil
              </Button>
            </div>
          }
        />
        <CardBody>
          <div className="dx-oauth-banner">
            <div className="dx-oauth-banner__meta">
              <Badge variant={oauthConfig?.configured ? "success" : "warning"} dot>
                {oauthConfig?.configured ? "OAuth 2.0 configurado" : "OAuth 2.0 pendiente de Client ID"}
              </Badge>
              <Badge variant="info">
                {authorizedCount} / {accounts.length} autorizada(s)
              </Badge>
              <Badge variant={oauthConfig?.dpapiAvailable ? "success" : "neutral"}>
                Bóveda DPAPI: {oauthConfig?.dpapiAvailable ? "Activa (Windows)" : "No disponible en este SO"}
              </Badge>
            </div>
            <p className="dx-muted-text" style={{ margin: "8px 0 0" }}>
              {oauthConfig?.notice ??
                "La autorización oficial usa Authorization Code + PKCE (S256) con scopes openid profile. Nunca captura cookies .ROBLOSECURITY ni contraseñas, y no sustituye la sesión del cliente Roblox Player."}
            </p>
            {!oauthConfig?.configured && (
              <div style={{ marginTop: 8 }}>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<KeyRound size={14} />}
                  onClick={() => setActiveSection("settings")}
                >
                  Configurar Client ID en Settings &gt; Accounts
                </Button>
              </div>
            )}
          </div>

          <Card>
        <CardBody>
          <form
            onSubmit={(e) => void handleQuickAddByUsername(e)}
            style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}
          >
            <div style={{ flex: "1 1 260px" }}>
              <Input
                placeholder="Alta rápida: escribe solo @username (autocompleta ID y avatar)..."
                value={quickAddUsername}
                onChange={(e) => setQuickAddUsername(e.target.value)}
                disabled={quickAddBusy}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={quickAddBusy || !quickAddUsername.trim()}
            >
              <Plus size={14} /> {quickAddBusy ? "Buscando..." : "Buscar y agregar"}
            </Button>
          </form>
        </CardBody>
      </Card>

      {duplicateAlerts.length > 0 && (
            <div className="dx-alert-strip dx-alert-strip--warning" style={{ marginTop: 12 }}>
              <AlertTriangle size={16} />
              <span>Posibles perfiles duplicados detectados: {duplicateAlerts.join(", ")}</span>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Toolbar: Search, Filters, View Switcher */}
      <Card>
        <CardBody>
          <div className="dx-toolbar">
            <Input
              placeholder="Buscar por usuario, display name, User ID, etiqueta o nota..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search size={14} />}
            />
            <select
              className="dx-select"
              aria-label="Filtrar por grupo"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
            >
              <option value="all">Todos los grupos</option>
              <option value="none">Sin grupo</option>
              {accountGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <select
              className="dx-select"
              aria-label="Filtrar por estado OAuth"
              value={authFilter}
              onChange={(e) => setAuthFilter(e.target.value)}
            >
              <option value="all">Todos los estados</option>
              {Object.entries(OAUTH_STATE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              className="dx-select"
              aria-label="Ordenar perfiles"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "username" | "recent" | "favorites")}
            >
              <option value="username">Orden: Usuario A-Z</option>
              <option value="favorites">Orden: Favoritos primero</option>
              <option value="recent">Orden: Recientes</option>
            </select>
            <Button
              size="sm"
              variant={onlyFavorites ? "primary" : "secondary"}
              leftIcon={<Star size={14} />}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              Favoritos
            </Button>
            <div className="dx-view-toggle" role="group" aria-label="Vista de cuentas">
              <Button
                size="sm"
                variant={viewMode === "cards" ? "primary" : "ghost"}
                leftIcon={<LayoutGrid size={14} />}
                onClick={() => setViewMode("cards")}
              >
                Tarjetas
              </Button>
              <Button
                size="sm"
                variant={viewMode === "table" ? "primary" : "ghost"}
                leftIcon={<List size={14} />}
                onClick={() => setViewMode("table")}
              >
                Tabla
              </Button>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="dx-bulk-bar" style={{ marginTop: 12 }}>
              <span>
                <strong>{selectedIds.length}</strong> perfil(es) seleccionado(s)
              </span>
              <select
                className="dx-select"
                value={bulkGroupId}
                onChange={(e) => setBulkGroupId(e.target.value)}
              >
                <option value="">Sin grupo</option>
                {accountGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await bulkAssignGroup(selectedIds, bulkGroupId || null);
                  setSelectedIds([]);
                }}
              >
                Asignar grupo
              </Button>
              <input
                className="dx-input-raw"
                placeholder="Etiqueta en lote..."
                value={bulkTagInput}
                onChange={(e) => setBulkTagInput(e.target.value)}
              />
              <Button size="sm" variant="secondary" leftIcon={<Tag size={13} />} onClick={handleBulkTag}>
                Etiquetar
              </Button>
              <Button
                size="sm"
                variant="danger"
                leftIcon={<Trash2 size={13} />}
                onClick={async () => {
                  await bulkDeleteAccounts(selectedIds);
                  setSelectedIds([]);
                }}
              >
                Eliminar lote
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Main List: Card View or Table View */}
      {filteredAccounts.length === 0 ? (
        <EmptyState
          icon={<Users size={28} />}
          title="Sin perfiles que coincidan"
          description="Crea un perfil local, consulta un usuario público de Roblox o ajusta los filtros activos."
          actions={
            <Button variant="primary" leftIcon={<Plus size={14} />} onClick={() => setCreateOpen(true)}>
              Crear primer perfil
            </Button>
          }
        />
      ) : viewMode === "cards" ? (
        <div className="dx-accounts-grid">
          {filteredAccounts.map((acc) => {
            const meta = getMeta(acc.id);
            const grp = acc.groupId ? groupMap.get(acc.groupId) : undefined;
            const authInfo = OAUTH_STATE_LABELS[meta.oauthState] ?? OAUTH_STATE_LABELS.local_only;
            const checked = selectedIds.includes(acc.id);
            const busy = oauthBusyId === acc.id;

            return (
              <Card key={acc.id} className={checked ? "dx-card--selected" : ""}>
                <CardBody>
                  <div className="dx-account-card__top">
                    <label className="dx-checkbox-inline">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(acc.id)}
                        aria-label={`Seleccionar ${acc.username}`}
                      />
                    </label>
                    <div className="dx-account-avatar">
                      {acc.avatarUrl ? (
                        <img src={acc.avatarUrl} alt={acc.username} />
                      ) : (
                        <span>{acc.username.slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="dx-account-card__identity">
                      <div className="dx-account-card__name">
                        <strong>{acc.displayName || acc.username}</strong>
                        <button
                          type="button"
                          className={`dx-star-btn ${meta.isFavorite ? "dx-star-btn--active" : ""}`}
                          aria-label={meta.isFavorite ? "Quitar favorito" : "Marcar favorito"}
                          onClick={() =>
                            updateAccountMeta({ accountId: acc.id, isFavorite: !meta.isFavorite })
                          }
                        >
                          <Star size={14} />
                        </button>
                      </div>
                      <span className="dx-muted-text">
                        @{acc.username} {acc.robloxUserId ? `· ID ${acc.robloxUserId}` : ""}
                      </span>
                    </div>
                  </div>

                  <div className="dx-account-card__badges">
                    <Badge variant={authInfo.variant} dot>
                      {authInfo.label}
                    </Badge>
                    {grp && (
                      <span
                        className="dx-group-pill"
                        style={{ borderColor: grp.colorHex, color: grp.colorHex }}
                      >
                        {grp.name}
                      </span>
                    )}
                    {meta.tags.map((t) => (
                      <Badge key={t} variant="neutral">
                        #{t}
                      </Badge>
                    ))}
                  </div>

                  {meta.oauthLastError && (
                    <p className="dx-error-hint">{meta.oauthLastError}</p>
                  )}

                  <div className="dx-account-card__actions">
                    {meta.oauthState === "authorized" ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy}
                          leftIcon={<RefreshCw size={13} />}
                          onClick={() => handleOAuthRefresh(acc.id)}
                        >
                          Renovar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy}
                          leftIcon={<Unlink size={13} />}
                          onClick={() => handleOAuthRevoke(acc.id)}
                        >
                          Revocar
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busy}
                        leftIcon={<ShieldCheck size={13} />}
                        onClick={() => handleOAuthStart(acc.id)}
                      >
                        Vincular Roblox
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Eye size={13} />}
                      onClick={() => setDetailsAccount(acc)}
                    >
                      Detalles
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Edit3 size={13} />}
                      onClick={() => openEdit(acc)}
                    >
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Trash2 size={13} />}
                      onClick={() => deleteAccount(acc.id)}
                    >
                      Eliminar
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardBody>
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="dx-icon-btn"
                        onClick={toggleSelectAll}
                        aria-label="Seleccionar todos"
                      >
                        <CheckSquare size={14} />
                      </button>
                    </th>
                    <th>Usuario</th>
                    <th>User ID</th>
                    <th>Grupo</th>
                    <th>Etiquetas</th>
                    <th>Estado OAuth</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAccounts.map((acc) => {
                    const meta = getMeta(acc.id);
                    const grp = acc.groupId ? groupMap.get(acc.groupId) : undefined;
                    const authInfo =
                      OAUTH_STATE_LABELS[meta.oauthState] ?? OAUTH_STATE_LABELS.local_only;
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
                          <strong>{acc.displayName || acc.username}</strong>{" "}
                          <span className="dx-muted-text">@{acc.username}</span>
                        </td>
                        <td>{acc.robloxUserId ?? "—"}</td>
                        <td>{grp ? grp.name : "Sin grupo"}</td>
                        <td>{meta.tags.length ? meta.tags.join(", ") : "—"}</td>
                        <td>
                          <Badge variant={authInfo.variant} dot>
                            {authInfo.label}
                          </Badge>
                        </td>
                        <td>
                          <div className="dx-inline-actions">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleOAuthStart(acc.id)}
                            >
                              {meta.oauthState === "authorized" ? "Re-vincular" : "Vincular"}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setDetailsAccount(acc)}>
                              Detalles
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => openEdit(acc)}>
                              Editar
                            </Button>
                          </div>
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

      {/* Modal: Create Account */}
      <Modal
        open={createOpen}
        title="Registrar perfil en Account Center"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="dx-form-stack">
          <div className="dx-inline-actions">
            <Input
              label="Username de Roblox"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ej. Builderman"
              required
            />
            <Button
              variant="secondary"
              loading={lookingUp}
              leftIcon={<UserCheck size={14} />}
              onClick={handleLookup}
              style={{ marginTop: 22 }}
            >
              Verificar público
            </Button>
          </div>
          {lookupFeedback && <p className="dx-muted-text">{lookupFeedback}</p>}
          <Input
            label="Display Name (opcional)"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <label className="dx-field-label">
            Grupo
            <select
              className="dx-select"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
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
            label="Etiquetas (separadas por coma)"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="main, testing, dev"
          />
          <Input
            label="Notas locales"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas de organización..."
          />
          <div className="dx-modal-actions">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Guardar perfil
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Account Details */}
      <Modal
        open={Boolean(detailsAccount)}
        title={detailsAccount ? `Detalles: @${detailsAccount.username}` : "Detalles"}
        onClose={() => setDetailsAccount(null)}
      >
        {detailsAccount && (() => {
          const m = getMeta(detailsAccount.id);
          const authInfo = OAUTH_STATE_LABELS[m.oauthState] ?? OAUTH_STATE_LABELS.local_only;
          const profileUrl =
            m.profileUrl ??
            (detailsAccount.robloxUserId
              ? `https://www.roblox.com/users/${detailsAccount.robloxUserId}/profile`
              : null);
          return (
            <div className="dx-details-list">
              <div><strong>Username:</strong> @{detailsAccount.username}</div>
              <div><strong>Display Name:</strong> {detailsAccount.displayName ?? "—"}</div>
              <div><strong>Roblox User ID:</strong> {detailsAccount.robloxUserId ?? "—"}</div>
              <div>
                <strong>Estado OAuth 2.0:</strong>{" "}
                <Badge variant={authInfo.variant} dot>{authInfo.label}</Badge>
              </div>
              <div><strong>Scopes autorizados:</strong> {m.oauthScopes ?? "Ninguno"}</div>
              <div><strong>Expiración de access token:</strong> {m.oauthExpiresAt ?? "—"}</div>
              <div><strong>OAuth Subject (sub):</strong> {m.oauthSubject ?? "—"}</div>
              <div><strong>Fecha de creación cuenta Roblox:</strong> {m.accountCreatedAt ?? "—"}</div>
              <div><strong>Etiquetas:</strong> {m.tags.length ? m.tags.join(", ") : "—"}</div>
              <div><strong>Notas:</strong> {detailsAccount.notes ?? "—"}</div>
              <div><strong>Registrado localmente:</strong> {detailsAccount.createdAt}</div>
              {profileUrl && (
                <div>
                  <a href={profileUrl} target="_blank" rel="noreferrer" className="dx-link-inline">
                    Abrir perfil público en Roblox <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Modal: Edit Account */}
      <Modal
        open={Boolean(editAccount)}
        title={editAccount ? `Editar @${editAccount.username}` : "Editar perfil"}
        onClose={() => setEditAccount(null)}
      >
        <form onSubmit={handleSaveEdit} className="dx-form-stack">
          <Input
            label="Display Name"
            value={editDisplayName}
            onChange={(e) => setEditDisplayName(e.target.value)}
          />
          <label className="dx-field-label">
            Grupo
            <select
              className="dx-select"
              value={editGroupId}
              onChange={(e) => setEditGroupId(e.target.value)}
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
            label="Etiquetas (separadas por coma)"
            value={editTags}
            onChange={(e) => setEditTags(e.target.value)}
          />
          <Input
            label="Notas"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
          />
          <div className="dx-modal-actions">
            <Button variant="ghost" onClick={() => setEditAccount(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Guardar cambios
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
