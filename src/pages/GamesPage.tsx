import React, { useMemo, useState } from "react";
import {
  Gamepad2,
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
import { useAppShell, useGames, useProcesses } from "@/hooks/useAppStore";
import type { PublicServerInfo, RobloxGameInfo } from "@/types/backend";

export const GamesPage: React.FC = () => {
  const { searchQuery } = useAppShell();
  const {
    games,
    searchGames,
    listPublicServers,
    createGame,
    toggleFavorite,
    deleteGame,
    clearApiCache,
  } = useGames();
  const { launchExperience } = useProcesses();

  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [placeIdInput, setPlaceIdInput] = useState("");
  const [nameInput, setNameInput] = useState("");

  const [apiQuery, setApiQuery] = useState("");
  const [apiResults, setApiResults] = useState<RobloxGameInfo[]>([]);
  const [searchingApi, setSearchingApi] = useState(false);

  const [serversModalGame, setServersModalGame] = useState<{ placeId: number; name: string } | null>(null);
  const [publicServers, setPublicServers] = useState<PublicServerInfo[]>([]);
  const [loadingServers, setLoadingServers] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (onlyFavorites && !g.isFavorite) return false;
      if (!q) return true;
      return g.name.toLowerCase().includes(q) || String(g.placeId).includes(q);
    });
  }, [games, onlyFavorites, searchQuery]);

  const handleAddGame = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = Number(placeIdInput.trim());
    if (!Number.isFinite(pid) || pid <= 0) return;
    await createGame({
      placeId: pid,
      name: nameInput.trim() || undefined,
    });
    setPlaceIdInput("");
    setNameInput("");
    setShowAdd(false);
  };

  const handleSearchApi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiQuery.trim()) return;
    setSearchingApi(true);
    try {
      const results = await searchGames(apiQuery.trim());
      setApiResults(results);
    } finally {
      setSearchingApi(false);
    }
  };

  const openServersModal = async (placeId: number, name: string) => {
    setServersModalGame({ placeId, name });
    setLoadingServers(true);
    try {
      const list = await listPublicServers(placeId, 25);
      setPublicServers(list);
    } finally {
      setLoadingServers(false);
    }
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-toolbar">
        <div className="dx-inline-actions">
          <Button
            variant={!onlyFavorites ? "primary" : "secondary"}
            size="sm"
            onClick={() => setOnlyFavorites(false)}
          >
            Todos ({games.length})
          </Button>
          <Button
            variant={onlyFavorites ? "primary" : "secondary"}
            size="sm"
            leftIcon={<Star size={13} />}
            onClick={() => setOnlyFavorites(true)}
          >
            Favoritos ({games.filter((g) => g.isFavorite).length})
          </Button>
        </div>

        <div className="dx-inline-actions">
          <Button variant="ghost" size="sm" onClick={() => void clearApiCache()}>
            Limpiar caché API
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus size={14} />}
            onClick={() => setShowAdd(true)}
          >
            Agregar por Place ID
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Buscador Oficial de Experiencias (API Pública)"
          subtitle="Con caché TTL en memoria y reintentos controlados ante 429/5xx"
        />
        <CardBody>
          <form className="dx-inline-field" onSubmit={(e) => void handleSearchApi(e)}>
            <Input
              placeholder="Buscar experiencia en Roblox (ej. Blox Fruits, Adopt Me)..."
              value={apiQuery}
              onChange={(e) => setApiQuery(e.target.value)}
            />
            <Button type="submit" variant="secondary" loading={searchingApi} leftIcon={<Search size={14} />}>
              Buscar
            </Button>
          </form>

          {apiResults.length > 0 && (
            <div className="dx-card-grid" style={{ marginTop: 14 }}>
              {apiResults.map((item) => (
                <div key={item.placeId} className="dx-mini-card">
                  <strong>{item.name}</strong>
                  <div className="dx-cell-sub">
                    Place ID: {item.placeId}
                    {item.playing !== null ? ` · ${item.playing.toLocaleString()} jugando` : ""}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Plus size={13} />}
                    onClick={() =>
                      void createGame({
                        placeId: item.placeId,
                        name: item.name,
                        universeId: item.universeId,
                        thumbnailUrl: item.thumbnailUrl,
                      })
                    }
                  >
                    Guardar en catálogo
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<Gamepad2 size={26} />}
              title="Sin experiencias guardadas"
              description="Agrega tus juegos favoritos por Place ID o usando el buscador oficial."
            />
          </CardBody>
        </Card>
      ) : (
        <div className="dx-card-grid">
          {filtered.map((g) => (
            <Card key={g.id}>
              <CardBody>
                <div className="dx-account-card">
                  <div className="dx-account-card__top">
                    <strong>{g.name}</strong>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Alternar favorito de ${g.name}`}
                      onClick={() => void toggleFavorite(g.id)}
                      leftIcon={
                        <Star
                          size={14}
                          color={g.isFavorite ? "#F59E0B" : "var(--text-muted)"}
                          fill={g.isFavorite ? "#F59E0B" : "none"}
                        />
                      }
                    />
                  </div>
                  <div className="dx-cell-sub">Place ID: {g.placeId}</div>
                  <div className="dx-inline-actions" style={{ marginTop: 8 }}>
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Play size={13} />}
                      onClick={() => void launchExperience({ placeId: g.placeId, gameName: g.name })}
                    >
                      Abrir
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Server size={13} />}
                      onClick={() => void openServersModal(g.placeId, g.name)}
                    >
                      Servidores
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Eliminar ${g.name}`}
                      leftIcon={<Trash2 size={13} />}
                      onClick={() => void deleteGame(g.id)}
                    />
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal open={showAdd} title="Agregar experiencia por Place ID" onClose={() => setShowAdd(false)}>
        <form className="dx-form-stack" onSubmit={(e) => void handleAddGame(e)}>
          <Input
            label="Place ID"
            type="number"
            placeholder="Ej. 2753915549"
            value={placeIdInput}
            onChange={(e) => setPlaceIdInput(e.target.value)}
            required
          />
          <Input
            label="Nombre (opcional, se consultará si queda vacío)"
            placeholder="Nombre de la experiencia"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />
          <div className="dx-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setShowAdd(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Guardar
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={serversModalGame !== null}
        title={`Servidores públicos — ${serversModalGame?.name ?? ""}`}
        onClose={() => setServersModalGame(null)}
      >
        {loadingServers ? (
          <div className="dx-cell-sub">Consultando servidores públicos oficiales...</div>
        ) : publicServers.length === 0 ? (
          <div className="dx-cell-sub">No se encontraron servidores públicos disponibles.</div>
        ) : (
          <div className="dx-profile-list">
            {publicServers.map((srv) => (
              <div key={srv.jobId} className="dx-profile-row">
                <div>
                  <Badge variant="info">
                    {srv.playing}/{srv.maxPlayers} jugadores
                  </Badge>
                  <div className="dx-cell-sub">
                    Ping: {srv.ping ?? "—"} ms · FPS: {srv.fps ? srv.fps.toFixed(0) : "—"}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Play size={13} />}
                  onClick={() => {
                    if (serversModalGame) {
                      void launchExperience({
                        placeId: serversModalGame.placeId,
                        gameName: serversModalGame.name,
                        jobId: srv.jobId,
                      });
                    }
                  }}
                >
                  Unirse
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};
