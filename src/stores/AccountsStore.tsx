import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type { AccountGroup, AccountRecord, PublicRobloxUser } from "@/types/backend";
import { useNotifications } from "./NotificationStore";

interface AccountsContextValue {
  accounts: AccountRecord[];
  accountGroups: AccountGroup[];
  refreshAccounts: () => Promise<void>;
  lookupPublicUser: (username: string) => Promise<PublicRobloxUser>;
  createAccount: (params: {
    username: string;
    displayName?: string | null;
    robloxUserId?: number | null;
    avatarUrl?: string | null;
    groupId?: string | null;
    status?: string | null;
    notes?: string | null;
  }) => Promise<AccountRecord>;
  updateAccount: (params: {
    id: string;
    displayName?: string | null;
    groupId?: string | null;
    status?: string | null;
    notes?: string | null;
  }) => Promise<AccountRecord>;
  deleteAccount: (id: string) => Promise<void>;
  bulkAssignGroup: (accountIds: string[], groupId: string | null) => Promise<number>;
  bulkDeleteAccounts: (accountIds: string[]) => Promise<number>;
  createGroup: (name: string, colorHex: string) => Promise<AccountGroup>;
  updateGroup: (id: string, name: string, colorHex: string) => Promise<AccountGroup>;
  deleteGroup: (id: string) => Promise<void>;
}

const AccountsContext = createContext<AccountsContextValue | null>(null);

export const AccountsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushNotification } = useNotifications();
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [accountGroups, setAccountGroups] = useState<AccountGroup[]>([]);

  const refreshAccounts = useCallback(async () => {
    const [accs, grps] = await Promise.all([api.listAccounts(), api.listAccountGroups()]);
    setAccounts(accs);
    setAccountGroups(grps);
  }, []);

  const lookupPublicUser = useCallback(async (username: string) => {
    return api.lookupPublicRobloxUser(username);
  }, []);

  const createAccount = useCallback(
    async (params: Parameters<AccountsContextValue["createAccount"]>[0]) => {
      const created = await api.createAccountProfile(params);
      await refreshAccounts();
      pushNotification("success", "Perfil guardado", `${created.username} agregado correctamente.`);
      return created;
    },
    [pushNotification, refreshAccounts],
  );

  const updateAccount = useCallback(
    async (params: Parameters<AccountsContextValue["updateAccount"]>[0]) => {
      const updated = await api.updateAccount(params);
      await refreshAccounts();
      pushNotification("success", "Perfil actualizado", updated.username);
      return updated;
    },
    [pushNotification, refreshAccounts],
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      await api.deleteAccount(id);
      await refreshAccounts();
      pushNotification("info", "Perfil eliminado", "Registro eliminado de SQLite.");
    },
    [pushNotification, refreshAccounts],
  );

  const bulkAssignGroup = useCallback(
    async (accountIds: string[], groupId: string | null) => {
      const count = await api.bulkAssignAccountGroup(accountIds, groupId);
      await refreshAccounts();
      pushNotification("success", "Grupos actualizados", `${count} perfil(es) actualizado(s).`);
      return count;
    },
    [pushNotification, refreshAccounts],
  );

  const bulkDeleteAccounts = useCallback(
    async (accountIds: string[]) => {
      const count = await api.bulkDeleteAccounts(accountIds);
      await refreshAccounts();
      pushNotification("info", "Eliminación por lotes", `${count} perfil(es) eliminado(s).`);
      return count;
    },
    [pushNotification, refreshAccounts],
  );

  const createGroup = useCallback(
    async (name: string, colorHex: string) => {
      const grp = await api.createAccountGroup(name, colorHex);
      await refreshAccounts();
      pushNotification("success", "Grupo creado", grp.name);
      return grp;
    },
    [pushNotification, refreshAccounts],
  );

  const updateGroup = useCallback(
    async (id: string, name: string, colorHex: string) => {
      const grp = await api.updateAccountGroup(id, name, colorHex);
      await refreshAccounts();
      pushNotification("success", "Grupo actualizado", grp.name);
      return grp;
    },
    [pushNotification, refreshAccounts],
  );

  const deleteGroup = useCallback(
    async (id: string) => {
      await api.deleteAccountGroup(id);
      await refreshAccounts();
      pushNotification("info", "Grupo eliminado", "Las cuentas del grupo quedaron sin asignar.");
    },
    [pushNotification, refreshAccounts],
  );

  const value = useMemo<AccountsContextValue>(
    () => ({
      accounts,
      accountGroups,
      refreshAccounts,
      lookupPublicUser,
      createAccount,
      updateAccount,
      deleteAccount,
      bulkAssignGroup,
      bulkDeleteAccounts,
      createGroup,
      updateGroup,
      deleteGroup,
    }),
    [
      accounts,
      accountGroups,
      refreshAccounts,
      lookupPublicUser,
      createAccount,
      updateAccount,
      deleteAccount,
      bulkAssignGroup,
      bulkDeleteAccounts,
      createGroup,
      updateGroup,
      deleteGroup,
    ],
  );

  return <AccountsContext.Provider value={value}>{children}</AccountsContext.Provider>;
};

export function useAccounts(): AccountsContextValue {
  const ctx = useContext(AccountsContext);
  if (!ctx) throw new Error("useAccounts debe usarse dentro de AccountsProvider");
  return ctx;
}
