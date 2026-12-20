import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type {
  AccountExtendedMeta,
  AccountGroup,
  AccountRecord,
  GroupExtendedMeta,
  OAuthConfigStatus,
  OAuthLinkResult,
  PublicRobloxUser,
} from "@/types/backend";
import { useNotifications } from "./NotificationStore";

interface AccountsContextValue {
  accounts: AccountRecord[];
  accountGroups: AccountGroup[];
  accountMetaMap: Record<string, AccountExtendedMeta>;
  groupMetaMap: Record<string, GroupExtendedMeta>;
  oauthConfig: OAuthConfigStatus | null;
  refreshAccounts: () => Promise<void>;
  refreshOAuthConfig: () => Promise<OAuthConfigStatus>;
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
  updateAccountMeta: (params: {
    accountId: string;
    tags?: string[] | null;
    isFavorite?: boolean | null;
    profileUrl?: string | null;
  }) => Promise<void>;
  startOAuthLink: (accountId: string) => Promise<OAuthLinkResult>;
  refreshAccountOAuth: (accountId: string) => Promise<OAuthLinkResult>;
  revokeAccountOAuth: (accountId: string) => Promise<boolean>;
  deleteAccount: (id: string) => Promise<void>;
  bulkAssignGroup: (accountIds: string[], groupId: string | null) => Promise<number>;
  bulkDeleteAccounts: (accountIds: string[]) => Promise<number>;
  createGroup: (name: string, colorHex: string) => Promise<AccountGroup>;
  updateGroup: (id: string, name: string, colorHex: string) => Promise<AccountGroup>;
  updateGroupExtended: (params: {
    id: string;
    name: string;
    colorHex: string;
    description?: string | null;
    icon?: string | null;
    sortOrder?: number | null;
  }) => Promise<AccountGroup>;
  deleteGroup: (id: string) => Promise<void>;
  deleteGroupWithReassignment: (id: string, reassignToGroupId?: string | null) => Promise<void>;
}

const AccountsContext = createContext<AccountsContextValue | null>(null);

export const AccountsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushNotification } = useNotifications();
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [accountGroups, setAccountGroups] = useState<AccountGroup[]>([]);
  const [accountMetaMap, setAccountMetaMap] = useState<Record<string, AccountExtendedMeta>>({});
  const [groupMetaMap, setGroupMetaMap] = useState<Record<string, GroupExtendedMeta>>({});
  const [oauthConfig, setOAuthConfig] = useState<OAuthConfigStatus | null>(null);

  const refreshOAuthConfig = useCallback(async () => {
    const cfg = await api.getOAuthConfigStatus();
    setOAuthConfig(cfg);
    return cfg;
  }, []);

  const refreshAccounts = useCallback(async () => {
    const [accs, grps, accMeta, grpMeta, oauth] = await Promise.all([
      api.listAccounts(),
      api.listAccountGroups(),
      api.listAccountExtendedMeta(),
      api.listGroupExtendedMeta(),
      api.getOAuthConfigStatus(),
    ]);
    setAccounts(accs);
    setAccountGroups(grps);
    setAccountMetaMap(
      Object.fromEntries(accMeta.map((m) => [m.accountId, m])),
    );
    setGroupMetaMap(
      Object.fromEntries(grpMeta.map((m) => [m.groupId, m])),
    );
    setOAuthConfig(oauth);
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
      pushNotification("success", "Perfil actualizado", `${updated.username} guardado.`);
      return updated;
    },
    [pushNotification, refreshAccounts],
  );

  const updateAccountMeta = useCallback(
    async (params: Parameters<AccountsContextValue["updateAccountMeta"]>[0]) => {
      await api.updateAccountExtendedMeta(params);
      setAccountMetaMap((prev) => {
        const existing = prev[params.accountId] ?? {
          accountId: params.accountId,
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
        return {
          ...prev,
          [params.accountId]: {
            ...existing,
            tags: params.tags !== undefined && params.tags !== null ? params.tags : existing.tags,
            isFavorite:
              params.isFavorite !== undefined && params.isFavorite !== null
                ? params.isFavorite
                : existing.isFavorite,
            profileUrl:
              params.profileUrl !== undefined ? params.profileUrl : existing.profileUrl,
          },
        };
      });
      await refreshAccounts();
    },
    [refreshAccounts],
  );

  const startOAuthLink = useCallback(
    async (accountId: string) => {
      const res = await api.startRobloxOAuthLink(accountId);
      await refreshAccounts();
      pushNotification(
        res.oauthState === "authorized" ? "success" : "warning",
        "Autorización Roblox OAuth 2.0",
        res.message,
      );
      return res;
    },
    [pushNotification, refreshAccounts],
  );

  const refreshAccountOAuth = useCallback(
    async (accountId: string) => {
      const res = await api.refreshAccountOAuth(accountId);
      await refreshAccounts();
      pushNotification(
        res.oauthState === "authorized" ? "success" : "warning",
        "Renovación OAuth 2.0",
        res.message,
      );
      return res;
    },
    [pushNotification, refreshAccounts],
  );

  const revokeAccountOAuth = useCallback(
    async (accountId: string) => {
      const ok = await api.revokeAccountOAuth(accountId);
      await refreshAccounts();
      pushNotification(
        "info",
        "Autorización revocada",
        "Los tokens OAuth fueron revocados y eliminados de la bóveda local.",
      );
      return ok;
    },
    [pushNotification, refreshAccounts],
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      await api.deleteAccount(id);
      await refreshAccounts();
      pushNotification("info", "Perfil eliminado", "Se eliminó el perfil local.");
    },
    [pushNotification, refreshAccounts],
  );

  const bulkAssignGroup = useCallback(
    async (accountIds: string[], groupId: string | null) => {
      const affected = await api.bulkAssignAccountGroup(accountIds, groupId);
      await refreshAccounts();
      pushNotification(
        "success",
        "Grupo asignado en lote",
        `${affected} perfil(es) actualizado(s).`,
      );
      return affected;
    },
    [pushNotification, refreshAccounts],
  );

  const bulkDeleteAccounts = useCallback(
    async (accountIds: string[]) => {
      const affected = await api.bulkDeleteAccounts(accountIds);
      await refreshAccounts();
      pushNotification("info", "Perfiles eliminados", `${affected} perfil(es) eliminado(s).`);
      return affected;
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

  const updateGroupExtended = useCallback(
    async (params: Parameters<AccountsContextValue["updateGroupExtended"]>[0]) => {
      const grp = await api.updateGroupExtended(params);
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
      pushNotification("info", "Grupo eliminado", "Los perfiles asociados quedaron sin grupo.");
    },
    [pushNotification, refreshAccounts],
  );

  const deleteGroupWithReassignment = useCallback(
    async (id: string, reassignToGroupId?: string | null) => {
      await api.deleteGroupWithReassignment(id, reassignToGroupId ?? null);
      await refreshAccounts();
      pushNotification(
        "info",
        "Grupo eliminado",
        reassignToGroupId
          ? "Los perfiles fueron reasignados al grupo destino."
          : "Los perfiles asociados quedaron sin grupo.",
      );
    },
    [pushNotification, refreshAccounts],
  );

  const value = useMemo<AccountsContextValue>(
    () => ({
      accounts,
      accountGroups,
      accountMetaMap,
      groupMetaMap,
      oauthConfig,
      refreshAccounts,
      refreshOAuthConfig,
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
      createGroup,
      updateGroup,
      updateGroupExtended,
      deleteGroup,
      deleteGroupWithReassignment,
    }),
    [
      accounts,
      accountGroups,
      accountMetaMap,
      groupMetaMap,
      oauthConfig,
      refreshAccounts,
      refreshOAuthConfig,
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
      createGroup,
      updateGroup,
      updateGroupExtended,
      deleteGroup,
      deleteGroupWithReassignment,
    ],
  );

  return <AccountsContext.Provider value={value}>{children}</AccountsContext.Provider>;
};

export function useAccounts(): AccountsContextValue {
  const ctx = useContext(AccountsContext);
  if (!ctx) {
    throw new Error("useAccounts debe utilizarse dentro de AccountsProvider");
  }
  return ctx;
}
