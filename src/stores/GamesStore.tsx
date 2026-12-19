import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import * as api from "@/services/tauriClient";
import type {
  GameRecord,
  PrivateServerRecord,
  PublicServerInfo,
  RobloxGameInfo,
} from "@/types/backend";
import { useNotifications } from "./NotificationStore";

interface GamesContextValue {
  games: GameRecord[];
  privateServers: PrivateServerRecord[];
  refreshGames: () => Promise<void>;
  lookupGame: (placeId: number) => Promise<RobloxGameInfo>;
  searchGames: (query: string) => Promise<RobloxGameInfo[]>;
  listPublicServers: (placeId: number, limit?: number) => Promise<PublicServerInfo[]>;
  createGame: (params: {
    placeId: number;
    name?: string;
    universeId?: number | null;
    isFavorite?: boolean;
    thumbnailUrl?: string | null;
  }) => Promise<GameRecord>;
  updateGame: (id: string, name: string, isFavorite: boolean) => Promise<GameRecord>;
  toggleFavorite: (id: string) => Promise<GameRecord>;
  deleteGame: (id: string) => Promise<void>;
  createPrivateServer: (params: {
    gameId: string;
    name: string;
    accessCodeRef: string;
    notes?: string | null;
  }) => Promise<PrivateServerRecord>;
  updatePrivateServer: (params: {
    id: string;
    name: string;
    accessCodeRef: string;
    notes?: string | null;
  }) => Promise<PrivateServerRecord>;
  deletePrivateServer: (id: string) => Promise<void>;
  clearApiCache: () => Promise<number>;
}

const GamesContext = createContext<GamesContextValue | null>(null);

export const GamesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushNotification } = useNotifications();
  const [games, setGames] = useState<GameRecord[]>([]);
  const [privateServers, setPrivateServers] = useState<PrivateServerRecord[]>([]);

  const refreshGames = useCallback(async () => {
    const [g, ps] = await Promise.all([api.listGames(), api.listPrivateServers()]);
    setGames(g);
    setPrivateServers(ps);
  }, []);

  const lookupGame = useCallback((placeId: number) => api.lookupRobloxGame(placeId), []);
  const searchGames = useCallback((query: string) => api.searchRobloxGames(query), []);
  const listPublicServers = useCallback(
    (placeId: number, limit = 25) => api.listGamePublicServers(placeId, limit),
    [],
  );

  const createGame = useCallback(
    async (params: Parameters<GamesContextValue["createGame"]>[0]) => {
      const g = await api.createGame(params);
      await refreshGames();
      pushNotification("success", "Experiencia agregada", `${g.name} (${g.placeId})`);
      return g;
    },
    [pushNotification, refreshGames],
  );

  const updateGame = useCallback(
    async (id: string, name: string, isFavorite: boolean) => {
      const g = await api.updateGame(id, name, isFavorite);
      await refreshGames();
      pushNotification("success", "Experiencia actualizada", g.name);
      return g;
    },
    [pushNotification, refreshGames],
  );

  const toggleFavorite = useCallback(
    async (id: string) => {
      const g = await api.toggleGameFavorite(id);
      await refreshGames();
      return g;
    },
    [refreshGames],
  );

  const deleteGame = useCallback(
    async (id: string) => {
      await api.deleteGame(id);
      await refreshGames();
      pushNotification("info", "Experiencia eliminada", "Catálogo actualizado.");
    },
    [pushNotification, refreshGames],
  );

  const createPrivateServer = useCallback(
    async (params: Parameters<GamesContextValue["createPrivateServer"]>[0]) => {
      const ps = await api.createPrivateServer(params);
      await refreshGames();
      pushNotification("success", "Servidor privado creado", ps.name);
      return ps;
    },
    [pushNotification, refreshGames],
  );

  const updatePrivateServer = useCallback(
    async (params: Parameters<GamesContextValue["updatePrivateServer"]>[0]) => {
      const ps = await api.updatePrivateServer(params);
      await refreshGames();
      pushNotification("success", "Servidor privado actualizado", ps.name);
      return ps;
    },
    [pushNotification, refreshGames],
  );

  const deletePrivateServer = useCallback(
    async (id: string) => {
      await api.deletePrivateServer(id);
      await refreshGames();
      pushNotification("info", "Servidor privado eliminado", "Registro eliminado.");
    },
    [pushNotification, refreshGames],
  );

  const clearApiCache = useCallback(async () => {
    const removed = await api.clearApiCache();
    pushNotification("info", "Caché API limpiada", `${removed} entrada(s) eliminada(s).`);
    return removed;
  }, [pushNotification]);

  const value = useMemo<GamesContextValue>(
    () => ({
      games,
      privateServers,
      refreshGames,
      lookupGame,
      searchGames,
      listPublicServers,
      createGame,
      updateGame,
      toggleFavorite,
      deleteGame,
      createPrivateServer,
      updatePrivateServer,
      deletePrivateServer,
      clearApiCache,
    }),
    [
      games,
      privateServers,
      refreshGames,
      lookupGame,
      searchGames,
      listPublicServers,
      createGame,
      updateGame,
      toggleFavorite,
      deleteGame,
      createPrivateServer,
      updatePrivateServer,
      deletePrivateServer,
      clearApiCache,
    ],
  );

  return <GamesContext.Provider value={value}>{children}</GamesContext.Provider>;
};

export function useGames(): GamesContextValue {
  const ctx = useContext(GamesContext);
  if (!ctx) throw new Error("useGames debe usarse dentro de GamesProvider");
  return ctx;
}
