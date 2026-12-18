import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  FolderPlus,
  Globe,
  KeyRound,
  Pencil,
  Radio,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
  Users,
} from "lucide-react";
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
import type { AccountGroup, AccountRecord, RobloxPresence } from "@/types/backend";

const GROUP_COLORS = ["#8B35E8", "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#EC4899"];

function statusVariant(status: AccountRecord["status"]): "success" | "danger" | "warning" | "neutral" {
  switch (status) {
    case "verified":
      return "success";
    case "expired":
      return "danger";
    case "locked":
      return "warning";
    default:
      return "neutral";
  }
}

function presenceLabel(presence?: RobloxPresence): { label: string; variant: "success" | "accent" | "neutral" } {
  if (!presence) return { label: "Sin consultar", variant: "neutral" };
  switch (presence.presenceType) {
    case 2:
      return {
        label: presence.lastLocation ? `En juego: ${presence.lastLocation}` : "En juego",
        variant: "success",
      };
    case 1:
      return { label: "En línea (Web)", variant: "accent" };
    case 3:
      return { label: "En Studio", variant: "accent" };
    default:
      return { label: "Desconectado", variant: "neutral" };
  }
}

export const AccountsPage: React.FC = () => {
  const {
    accounts,
    accountGroups,
    backendMode,
    searchQuery,
    refreshAccountsData,
    pushNotification,
  } = useAppStore();

  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>("all");
  const [presenceMap, setPresenceMap] = useState<Record<number, RobloxPresence>>({});
  const [isRefreshingPresence, setIsRefreshingPresence] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [isLaunchingWebLogin, setIsLaunchingWebLogin] = useState(false);

  // Manual cookie modal
  const [cookieModalOpen, setCookieModalOpen] = useState(false);
  const [cookieValue, setCookieValue] = useState("");
  const [cookieGroupId, setCookieGroupId] = useState<string>("");
  const [cookieNotes, setCookieNotes] = useState("");
  const [isSavingCookie, setIsSavingCookie] = useState(false);

  // Group modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AccountGroup | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupColor, setGroupColor] = useState(GROUP_COLORS[0]);
  const [isSavingGroup, setIsSavingGroup] = useState(false);

  // Edit account modal
  const [editingAccount, setEditingAccount] = useState<AccountRecord | null>(null);
  const [editGroupId, setEditGroupId] = useState<string>("");
  const [editNotes, setEditNotes] = useState("");
  const [isSavingAccount, setIsSavingAccount] = useState(false);

  // Delete confirmations
  const [deletingAccount, setDeletingAccount] = useState<AccountRecord | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<AccountGroup | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const groupMap = useMemo(() => {
    const map: Record<string, AccountGroup> = {};
    for (const g of accountGroups) {
      map[g.id] = g;
    }
    return map;
  }, [accountGroups]);

  const groupDropdownOptions = useMemo(
    () => [
      { value: "", label: "Sin grupo" },
      ...accountGroups.map((g) => ({ value: g.id, label: g.name })),
    ],
    [accountGroups]
  );

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (selectedGroupFilter === "ungrouped" && acc.groupId !== null) return false;
      if (
        selectedGroupFilter !== "all" &&
        selectedGroupFilter !== "ungrouped" &&
        acc.groupId !== selectedGroupFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        acc.username.toLowerCase().includes(q) ||
        (acc.displayName ?? "").toLowerCase().includes(q) ||
        (acc.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [accounts, selectedGroupFilter, searchQuery]);

  const handleOpenWebLogin = async () => {
    setIsLaunchingWebLogin(true);
    try {
      const targetGroup =
        selectedGroupFilter !== "all" && selectedGroupFilter !== "ungrouped"
          ? selectedGroupFilter
          : null;
      await backendService.openRobloxLoginWindow(targetGroup);
      pushNotification({
        type: "info",
        title: "Ventana de inicio de sesión abierta",
        message: "Inicia sesión en Roblox. La cookie .ROBLOSECURITY se capturará de forma cifrada.",
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "No se pudo abrir el login WebView",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsLaunchingWebLogin(false);
    }
  };

  const handleSaveCookieAccount = async () => {
    const trimmed = cookieValue.trim();
    if (!trimmed) {
      pushNotification({
        type: "warning",
        title: "Cookie requerida",
        message: "Pega la cookie .ROBLOSECURITY para validar la cuenta.",
      });
      return;
    }
    setIsSavingCookie(true);
    try {
      const saved = await backendService.addAccountByCookie(
        trimmed,
        cookieGroupId || null,
        cookieNotes.trim() || null
      );
      setCookieValue("");
      setCookieNotes("");
      setCookieGroupId("");
      setCookieModalOpen(false);
      await refreshAccountsData();
      pushNotification({
        type: "success",
        title: "Cuenta vinculada",
        message: `${saved.username} validada y almacenada con cifrado DPAPI.`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "No se pudo vincular la cuenta",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsSavingCookie(false);
    }
  };

  const handleVerifySession = async (account: AccountRecord) => {
    setVerifyingId(account.id);
    try {
      const updated = await backendService.verifyAccountSession(account.id);
      await refreshAccountsData();
      pushNotification({
        type: updated.status === "verified" ? "success" : "warning",
        title: `Sesión de ${updated.username}`,
        message:
          updated.status === "verified"
            ? "Credencial válida y activa en Roblox."
            : `Estado actualizado a: ${updated.status}.`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al verificar sesión",
        message: extractErrorMessage(err),
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleRefreshPresence = async () => {
    setIsRefreshingPresence(true);
    try {
      const list = await backendService.getAccountsPresence();
      const next: Record<number, RobloxPresence> = {};
      for (const item of list) {
        next[item.userId] = item;
      }
      setPresenceMap(next);
      pushNotification({
        type: "info",
        title: "Presencia actualizada",
        message: `Se consultó el estado en vivo de ${list.length} cuenta(s).`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al consultar presencia",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsRefreshingPresence(false);
    }
  };

  const openCreateGroupModal = () => {
    setEditingGroup(null);
    setGroupName("");
    setGroupColor(GROUP_COLORS[0]);
    setGroupModalOpen(true);
  };

  const openEditGroupModal = (group: AccountGroup) => {
    setEditingGroup(group);
    setGroupName(group.name);
    setGroupColor(group.colorHex);
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async () => {
    const trimmed = groupName.trim();
    if (!trimmed) return;
    setIsSavingGroup(true);
    try {
      if (editingGroup) {
        await backendService.updateAccountGroup(editingGroup.id, trimmed, groupColor);
      } else {
        await backendService.createAccountGroup(trimmed, groupColor);
      }
      setGroupModalOpen(false);
      await refreshAccountsData();
      pushNotification({
        type: "success",
        title: editingGroup ? "Grupo actualizado" : "Grupo creado",
        message: trimmed,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al guardar grupo",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsSavingGroup(false);
    }
  };

  const openEditAccountModal = (account: AccountRecord) => {
    setEditingAccount(account);
    setEditGroupId(account.groupId ?? "");
    setEditNotes(account.notes ?? "");
  };

  const handleSaveAccountEdit = async () => {
    if (!editingAccount) return;
    setIsSavingAccount(true);
    try {
      await backendService.updateAccount(
        editingAccount.id,
        editGroupId || null,
        editNotes.trim() || null
      );
      setEditingAccount(null);
      await refreshAccountsData();
      pushNotification({
        type: "success",
        title: "Cuenta actualizada",
        message: editingAccount.username,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al actualizar cuenta",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsSavingAccount(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deletingAccount) return;
    setIsDeleting(true);
    try {
      await backendService.deleteAccount(deletingAccount.id);
      setDeletingAccount(null);
      await refreshAccountsData();
      pushNotification({
        type: "success",
        title: "Cuenta eliminada",
        message: "Metadatos y credencial cifrada borrados de forma segura.",
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al eliminar cuenta",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!deletingGroup) return;
    setIsDeleting(true);
    try {
      await backendService.deleteAccountGroup(deletingGroup.id);
      if (selectedGroupFilter === deletingGroup.id) {
        setSelectedGroupFilter("all");
      }
      setDeletingGroup(null);
      await refreshAccountsData();
      pushNotification({
        type: "success",
        title: "Grupo eliminado",
        message: "Las cuentas asociadas pasaron a Sin grupo.",
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al eliminar grupo",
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
          title="Grupos de cuentas"
          subtitle="Organiza tus cuentas locales para lanzar en lote desde Open Roblox"
          action={
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FolderPlus size={14} />}
              onClick={openCreateGroupModal}
            >
              Nuevo grupo
            </Button>
          }
        />
        <CardBody>
          <div className="dx-pill-row" role="tablist" aria-label="Filtrar por grupo">
            <button
              type="button"
              className={`dx-chip-btn ${selectedGroupFilter === "all" ? "dx-chip-btn--active" : ""}`.trim()}
              onClick={() => setSelectedGroupFilter("all")}
            >
              Todas ({accounts.length})
            </button>
            <button
              type="button"
              className={`dx-chip-btn ${selectedGroupFilter === "ungrouped" ? "dx-chip-btn--active" : ""}`.trim()}
              onClick={() => setSelectedGroupFilter("ungrouped")}
            >
              Sin grupo ({accounts.filter((a) => !a.groupId).length})
            </button>
            {accountGroups.map((group) => {
              const count = accounts.filter((a) => a.groupId === group.id).length;
              return (
                <div key={group.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    className={`dx-chip-btn ${selectedGroupFilter === group.id ? "dx-chip-btn--active" : ""}`.trim()}
                    onClick={() => setSelectedGroupFilter(group.id)}
                  >
                    <span className="dx-color-dot" style={{ backgroundColor: group.colorHex }} />
                    {group.name} ({count})
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Editar grupo ${group.name}`}
                    onClick={() => openEditGroupModal(group)}
                    leftIcon={<Pencil size={12} />}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Eliminar grupo ${group.name}`}
                    onClick={() => setDeletingGroup(group)}
                    leftIcon={<Trash2 size={12} />}
                  />
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Cuentas de Roblox"
          subtitle="Almacenamiento cifrado con DPAPI local; SQLite conserva únicamente metadatos"
          action={
            <div className="dx-actions-row">
              <Button
                variant="ghost"
                size="sm"
                loading={isRefreshingPresence}
                disabled={accounts.length === 0 || backendMode !== "tauri"}
                leftIcon={<Radio size={14} />}
                onClick={() => void handleRefreshPresence()}
              >
                Presencia
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<KeyRound size={14} />}
                onClick={() => setCookieModalOpen(true)}
              >
                Ingreso por cookie
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={isLaunchingWebLogin}
                leftIcon={<Globe size={14} />}
                onClick={() => void handleOpenWebLogin()}
              >
                Iniciar sesión WebView
              </Button>
            </div>
          }
        />
        <CardBody>
          {filteredAccounts.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="Sin cuentas registradas"
              description={
                accounts.length === 0
                  ? "Vincula tu primera cuenta con el navegador seguro WebView o ingresando tu cookie .ROBLOSECURITY validada."
                  : "No hay cuentas que coincidan con el filtro o búsqueda actual."
              }
              actions={
                accounts.length === 0 ? (
                  <div className="dx-actions-row">
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Globe size={14} />}
                      onClick={() => void handleOpenWebLogin()}
                    >
                      Iniciar sesión WebView
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<KeyRound size={14} />}
                      onClick={() => setCookieModalOpen(true)}
                    >
                      Ingreso por cookie
                    </Button>
                  </div>
                ) : undefined
              }
            />
          ) : (
            <div className="dx-table-scroll">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Cuenta</th>
                    <th>Grupo</th>
                    <th>Estado</th>
                    <th>Presencia</th>
                    <th>Credencial</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAccounts.map((acc) => {
                    const group = acc.groupId ? groupMap[acc.groupId] : undefined;
                    const presence = acc.robloxUserId ? presenceMap[acc.robloxUserId] : undefined;
                    const presInfo = presenceLabel(presence);
                    return (
                      <tr key={acc.id}>
                        <td>
                          <div className="dx-account-cell">
                            <div className="dx-avatar">
                              {acc.avatarUrl ? (
                                <img src={acc.avatarUrl} alt={acc.username} />
                              ) : (
                                <User size={16} aria-hidden="true" />
                              )}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                                {acc.displayName ?? acc.username}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                @{acc.username}
                                {acc.robloxUserId ? ` · ID ${acc.robloxUserId}` : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          {group ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <span
                                className="dx-color-dot"
                                style={{ backgroundColor: group.colorHex }}
                              />
                              {group.name}
                            </span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>Sin grupo</span>
                          )}
                        </td>
                        <td>
                          <Badge variant={statusVariant(acc.status)} dot>
                            {acc.status}
                          </Badge>
                        </td>
                        <td>
                          <Badge variant={presInfo.variant}>{presInfo.label}</Badge>
                        </td>
                        <td>
                          <Badge variant={acc.hasCredential ? "accent" : "warning"}>
                            <ShieldCheck size={12} aria-hidden="true" />
                            {acc.hasCredential ? "DPAPI" : "Sin cookie"}
                          </Badge>
                        </td>
                        <td>
                          <div className="dx-actions-row">
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={verifyingId === acc.id}
                              onClick={() => void handleVerifySession(acc)}
                              leftIcon={<RefreshCw size={13} />}
                            >
                              Verificar
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Editar ${acc.username}`}
                              onClick={() => openEditAccountModal(acc)}
                              leftIcon={<Pencil size={13} />}
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Eliminar ${acc.username}`}
                              onClick={() => setDeletingAccount(acc)}
                              leftIcon={<Trash2 size={13} />}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Modal: Ingreso manual por cookie */}
      <Modal
        open={cookieModalOpen}
        onClose={() => setCookieModalOpen(false)}
        title="Vincular cuenta mediante cookie .ROBLOSECURITY"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCookieModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={isSavingCookie}
              disabled={!cookieValue.trim() || isSavingCookie}
              leftIcon={<CheckCircle2 size={14} />}
              onClick={() => void handleSaveCookieAccount()}
            >
              Validar y guardar
            </Button>
          </>
        }
      >
        <div className="dx-form-stack">
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            La cookie se valida directamente contra <code>users.roblox.com</code> desde Rust y se
            cifra con DPAPI local. Nunca se escribe en SQLite ni en los registros de actividad.
          </p>
          <div>
            <label
              htmlFor="dx-cookie-input"
              style={{ display: "block", fontSize: 12.5, marginBottom: 6, color: "var(--text-secondary)" }}
            >
              Cookie .ROBLOSECURITY
            </label>
            <textarea
              id="dx-cookie-input"
              className="dx-textarea"
              placeholder="_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you..."
              value={cookieValue}
              onChange={(e) => setCookieValue(e.target.value)}
            />
          </div>
          <Dropdown
            ariaLabel="Grupo de la cuenta"
            options={groupDropdownOptions}
            value={cookieGroupId}
            onChange={setCookieGroupId}
          />
          <Input
            label="Notas opcionales"
            placeholder="Ej. Cuenta principal de farmeo"
            value={cookieNotes}
            onChange={(e) => setCookieNotes(e.target.value)}
          />
        </div>
      </Modal>

      {/* Modal: Crear/Editar Grupo */}
      <Modal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title={editingGroup ? "Editar grupo de cuentas" : "Nuevo grupo de cuentas"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setGroupModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={isSavingGroup}
              disabled={!groupName.trim() || isSavingGroup}
              onClick={() => void handleSaveGroup()}
            >
              Guardar grupo
            </Button>
          </>
        }
      >
        <div className="dx-form-stack">
          <Input
            label="Nombre del grupo"
            placeholder="Ej. Main, Alts, Farm"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
          />
          <div>
            <span style={{ display: "block", fontSize: 12.5, marginBottom: 8, color: "var(--text-secondary)" }}>
              Color identificador
            </span>
            <div className="dx-pill-row">
              {GROUP_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  className={`dx-chip-btn ${groupColor === hex ? "dx-chip-btn--active" : ""}`.trim()}
                  onClick={() => setGroupColor(hex)}
                >
                  <span className="dx-color-dot" style={{ backgroundColor: hex }} />
                  {hex}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal: Editar cuenta */}
      <Modal
        open={editingAccount !== null}
        onClose={() => setEditingAccount(null)}
        title={`Editar cuenta: ${editingAccount?.username ?? ""}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingAccount(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={isSavingAccount}
              onClick={() => void handleSaveAccountEdit()}
            >
              Guardar cambios
            </Button>
          </>
        }
      >
        <div className="dx-form-stack">
          <Dropdown
            ariaLabel="Grupo asignado"
            options={groupDropdownOptions}
            value={editGroupId}
            onChange={setEditGroupId}
          />
          <Input
            label="Notas"
            placeholder="Notas internas de la cuenta"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
          />
        </div>
      </Modal>

      {/* Modal: Confirmar borrado de cuenta */}
      <Modal
        open={deletingAccount !== null}
        onClose={() => setDeletingAccount(null)}
        title="Eliminar cuenta de forma segura"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingAccount(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={isDeleting}
              onClick={() => void handleConfirmDeleteAccount()}
            >
              Eliminar cuenta
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Se eliminará la cuenta <strong>{deletingAccount?.username}</strong> de SQLite junto con su
          credencial DPAPI cifrada en el equipo. Esta acción no afecta tu cuenta en Roblox.
        </p>
      </Modal>

      {/* Modal: Confirmar borrado de grupo */}
      <Modal
        open={deletingGroup !== null}
        onClose={() => setDeletingGroup(null)}
        title="Eliminar grupo"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingGroup(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={isDeleting}
              onClick={() => void handleConfirmDeleteGroup()}
            >
              Eliminar grupo
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          ¿Eliminar el grupo <strong>{deletingGroup?.name}</strong>? Las cuentas vinculadas no se
          borrarán y quedarán sin grupo asignado.
        </p>
      </Modal>
    </>
  );
};
