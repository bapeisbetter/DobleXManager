import React, { useMemo, useState } from "react";
import {
  Gamepad2,
  Pencil,
  Play,
  Plus,
  Search,
  Server,
  Star,
  Trash2,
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
import { useAppStore } from "@/hooks/useAppStore";
import { backendService, extractErrorMessage } from "@/services/tauriClient";
import type {
  GameRecord,
  RobloxGameSearchItem,
  RobloxPublicServer,
} from "@/types/backend";

export const GamesPage: React.FC = () => {
  const {
    games,
    searchQuery,
    refreshGamesData,
    openLaunchWithPreset,
    pushNotification,
  } = useAppStore();

  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Add by Place ID
  const [placeIdInput, setPlaceIdInput] = useState("");
  const [customNameInput, setCustomNameInput] = useState("");
  const [isAddingPlace, setIsAddingPlace] = useState(false);

  // Live Roblox search
  const [robloxQuery, setRobloxQuery] = useState("");
  const [isSearchingRoblox, setIsSearchingRoblox] = useState(false);
  const [searchResults, setSearchResults] = useState<RobloxGameSearchItem[]>([]);

  // Edit modal
  const [editingGame, setEditingGame] = useState<GameRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editFav, setEditFav] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete modal
  const [deletingGame, setDeletingGame] = useState<GameRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Public servers modal
  const [serversGame, setServersGame] = useState<GameRecord | null>(null);
  const [publicServers, setPublicServers] = useState<RobloxPublicServer[]>([]);
  const [isLoadingServers, setIsLoadingServers] = useState(false);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (favoritesOnly && !g.isFavorite) return false;
      if (!q) return true;
      return g.name.toLowerCase().includes(q) || String(g.placeId).includes(q);
    });
  }, [games, favoritesOnly, searchQuery]);

  const handleAddByPlaceId = async () => {
    const placeId = Number.parseInt(placeIdInput.trim(), 10);
    if (!Number.isFinite(placeId) || placeId <= 0) {
      pushNotification({
        type: "warning",
        title: "Place ID inválido",
        message: "Ingresa un Place ID numérico positivo.",
      });
      return;
    }

    setIsAddingPlace(true);
    try {
      let name = customNameInput.trim() || null;
      let universeId: number | null = null;
      let thumbnailUrl: string | null = null;
      try {
        const details = await backendService.lookupRobloxGame(placeId);
        name = name ?? details.name;
        universeId = details.universeId;
        thumbnailUrl = details.thumbnailUrl;
      } catch {
        // Fallback to manual creation if Roblox lookup fails
      }

      const saved = await backendService.createGame({
        placeId,
        name,
        universeId,
        thumbnailUrl,
        isFavorite: false,
      });
      setPlaceIdInput("");
      setCustomNameInput("");
      await refreshGamesData();
      pushNotification({
        type: "success",
        title: "Experiencia guardada",
        message: `${saved.name} (${saved.placeId})`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "No se pudo guardar la experiencia",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsAddingPlace(false);
    }
  };

  const handleSearchRoblox = async () => {
    const q = robloxQuery.trim();
    if (!q) return;
    setIsSearchingRoblox(true);
    try {
      const results = await backendService.searchRobloxGames(q);
      setSearchResults(results);
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al buscar en Roblox",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsSearchingRoblox(false);
    }
  };

  const handleAddSearchResult = async (item: RobloxGameSearchItem) => {
    try {
      await backendService.createGame({
        placeId: item.placeId,
        name: item.name,
        universeId: item.universeId,
        isFavorite: false,
      });
      await refreshGamesData();
      pushNotification({
        type: "success",
        title: "Juego agregado",
        message: item.name,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "No se pudo agregar el juego",
        message: extractErrorMessage(err),
      });
    }
  };

  const handleToggleFavorite = async (game: GameRecord) => {
    try {
      await backendService.toggleGameFavorite(game.id);
      await refreshGamesData();
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al cambiar favorito",
        message: extractErrorMessage(err),
      });
    }
  };

  const handleSaveEdit = async () => {
    if (!editingGame || !editName.trim()) return;
    setIsSavingEdit(true);
    try {
      await backendService.updateGame(editingGame.id, editName.trim(), editFav);
      setEditingGame(null);
      await refreshGamesData();
      pushNotification({
        type: "success",
        title: "Experiencia actualizada",
        message: editName.trim(),
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al actualizar juego",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteGame = async () => {
    if (!deletingGame) return;
    setIsDeleting(true);
    try {
      await backendService.deleteGame(deletingGame.id);
      setDeletingGame(null);
      await refreshGamesData();
      pushNotification({
        type: "success",
        title: "Experiencia eliminada",
        message: deletingGame.name,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al eliminar juego",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenServers = async (game: GameRecord) => {
    setServersGame(game);
    setPublicServers([]);
    setIsLoadingServers(true);
    try {
      const page = await backendService.listGamePublicServers(game.placeId, false);
      setPublicServers(page.servers);
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al consultar servidores públicos",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsLoadingServers(false);
    }
  };

  return (
    <>
      <div className="dx-split-grid">
        <Card>
          <CardHeader
            title="Agregar experiencia por Place ID"
            subtitle="Consulta metadatos en Roblox automáticamente y guárdalo en SQLite"
          />
          <CardBody>
            <div className="dx-form-stack">
              <div className="dx-form-row">
                <Input
                  label="Place ID"
                  type="number"
                  placeholder="Ej. 4924922222"
                  value={placeIdInput}
                  onChange={(e) => setPlaceIdInput(e.target.value)}
                />
                <Input
                  label="Nombre personalizado (opcional)"
                  placeholder="Se obtiene de Roblox si queda vacío"
                  value={customNameInput}
                  onChange={(e) => setCustomNameInput(e.target.value)}
                />
              </div>
              <div>
                <Button
                  variant="primary"
                  size="sm"
                  loading={isAddingPlace}
                  disabled={!placeIdInput.trim() || isAddingPlace}
                  leftIcon={<Plus size={14} />}
                  onClick={() => void handleAddByPlaceId()}
                >
                  Agregar experiencia
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Buscar experiencias en Roblox"
            subtitle="Catálogo en vivo mediante Roblox Omni-Search API"
          />
          <CardBody>
            <div className="dx-form-stack">
              <div className="dx-actions-row">
                <div style={{ flex: 1 }}>
                  <Input
                    placeholder="Buscar por nombre (ej. Blox Fruits, Brookhaven)..."
                    value={robloxQuery}
                    onChange={(e) => setRobloxQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSearchRoblox();
                    }}
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={isSearchingRoblox}
                  leftIcon={<Search size={14} />}
                  onClick={() => void handleSearchRoblox()}
                >
                  Buscar
                </Button>
              </div>

              {searchResults.length > 0 && (
                <div className="dx-select-list" style={{ maxHeight: 180 }}>
                  {searchResults.map((item) => (
                    <div key={item.placeId} className="dx-activity-item">
                      <div className="dx-activity-item__main">
                        <span className="dx-activity-item__msg">{item.name}</span>
                        <span className="dx-activity-item__meta">
                          Place {item.placeId} · {item.playerCount.toLocaleString()} jugadores
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Plus size={13} />}
                        onClick={() => void handleAddSearchResult(item)}
                      >
                        Guardar
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Catálogo local de experiencias"
          subtitle={`${games.length} experiencia(s) guardada(s) en SQLite`}
          action={
            <button
              type="button"
              className={`dx-chip-btn ${favoritesOnly ? "dx-chip-btn--active" : ""}`.trim()}
              onClick={() => setFavoritesOnly((prev) => !prev)}
            >
              <Star size={13} aria-hidden="true" />
              Solo favoritos
            </button>
          }
        />
        <CardBody>
          {filteredGames.length === 0 ? (
            <EmptyState
              icon={<Gamepad2 size={22} />}
              title="Sin experiencias guardadas"
              description="Agrega un Place ID o busca un juego arriba para tener acceso rápido al lanzador."
            />
          ) : (
            <div className="dx-table-scroll">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Favorito</th>
                    <th>Experiencia</th>
                    <th>Place ID</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGames.map((game) => (
                    <tr key={game.id}>
                      <td>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Alternar favorito ${game.name}`}
                          onClick={() => void handleToggleFavorite(game)}
                          leftIcon={
                            <Star
                              size={15}
                              color={game.isFavorite ? "#F59E0B" : "var(--text-muted)"}
                              fill={game.isFavorite ? "#F59E0B" : "none"}
                            />
                          }
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                          {game.name}
                        </div>
                        {game.universeId && (
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            Universe {game.universeId}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{game.placeId}</td>
                      <td>
                        <div className="dx-actions-row">
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<Play size={13} />}
                            onClick={() =>
                              openLaunchWithPreset({
                                gameId: game.id,
                                placeId: game.placeId,
                                gameName: game.name,
                              })
                            }
                          >
                            Lanzar
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Server size={13} />}
                            onClick={() => void handleOpenServers(game)}
                          >
                            Servidores
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar ${game.name}`}
                            leftIcon={<Pencil size={13} />}
                            onClick={() => {
                              setEditingGame(game);
                              setEditName(game.name);
                              setEditFav(game.isFavorite);
                            }}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar ${game.name}`}
                            leftIcon={<Trash2 size={13} />}
                            onClick={() => setDeletingGame(game)}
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

      {/* Modal: Editar juego */}
      <Modal
        open={editingGame !== null}
        onClose={() => setEditingGame(null)}
        title="Editar experiencia"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingGame(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={isSavingEdit}
              disabled={!editName.trim() || isSavingEdit}
              onClick={() => void handleSaveEdit()}
            >
              Guardar
            </Button>
          </>
        }
      >
        <div className="dx-form-stack">
          <Input
            label="Nombre"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
          />
          <button
            type="button"
            className={`dx-chip-btn ${editFav ? "dx-chip-btn--active" : ""}`.trim()}
            onClick={() => setEditFav((prev) => !prev)}
          >
            <Star size={14} />
            Marcar como favorito
          </button>
        </div>
      </Modal>

      {/* Modal: Eliminar juego */}
      <Modal
        open={deletingGame !== null}
        onClose={() => setDeletingGame(null)}
        title="Eliminar experiencia"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingGame(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={isDeleting}
              onClick={() => void handleDeleteGame()}
            >
              Eliminar
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Se eliminará <strong>{deletingGame?.name}</strong> y los servidores privados vinculados a
          esta experiencia.
        </p>
      </Modal>

      {/* Modal: Servidores públicos */}
      <Modal
        open={serversGame !== null}
        onClose={() => setServersGame(null)}
        title={`Servidores públicos: ${serversGame?.name ?? ""}`}
        footer={
          <Button variant="ghost" onClick={() => setServersGame(null)}>
            Cerrar
          </Button>
        }
      >
        {isLoadingServers ? (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            Consultando servidores activos en Roblox...
          </p>
        ) : publicServers.length === 0 ? (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            No se encontraron servidores públicos disponibles.
          </p>
        ) : (
          <div className="dx-select-list">
            {publicServers.map((srv) => (
              <div key={srv.id} className="dx-activity-item">
                <div className="dx-activity-item__main">
                  <span className="dx-activity-item__msg" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                    {srv.id}
                  </span>
                  <span className="dx-activity-item__meta">
                    {srv.playing}/{srv.maxPlayers} jugadores
                    {srv.ping !== null ? ` · ${srv.ping} ms` : ""}
                    {srv.fps !== null ? ` · ${srv.fps.toFixed(0)} FPS` : ""}
                  </span>
                </div>
                <Badge variant="neutral">Público</Badge>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
};
