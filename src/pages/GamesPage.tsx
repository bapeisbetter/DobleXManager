import React, { useMemo, useState } from "react";
import {
  ExternalLink,
  Eye,
  Gamepad2,
  Play,
  Plus,
  Search,
  Server,
  Star,
  Trash2,
} from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Modal } from "@/components";
import { useGames } from "@/stores/GamesStore";
import { useProcesses } from "@/stores/ProcessStore";
import type { GameRecord, PublicServerInfo } from "@/types/backend";

export const GamesPage: React.FC = () => {
  const {
    games,
    privateServers,
    createGame,
    toggleFavorite,
    deleteGame,
    lookupGame,
    listPublicServers,
    createPrivateServer,
    deletePrivateServer,
  } = useGames();
  const { launchExperience } = useProcesses();

  const [tab, setTab] = useState<"catalog" | "private">("catalog");
  const [search, setSearch] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [placeId, setPlaceId] = useState("");
  const [gameName, setGameName] = useState("");
  const [lookingUp, setLookingUp] = useState(false);

  const [detailGame, setDetailGame] = useState<GameRecord | null>(null);
  const [publicServers, setPublicServers] = useState<PublicServerInfo[]>([]);
  const [loadingServers, setLoadingServers] = useState(false);

  const [psGameId, setPsGameId] = useState("");
  const [psName, setPsName] = useState("");
  const [psRef, setPsRef] = useState("");

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games.filter((g) => {
      if (onlyFavorites && !g.isFavorite) return false;
      if (!q) return true;
      return g.name.toLowerCase().includes(q) || String(g.placeId).includes(q);
    });
  }, [games, search, onlyFavorites]);

  const handleAddGame = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = Number(placeId);
    if (!pid || pid <= 0) return;
    let resolvedName = gameName.trim();
    let universeId: number | null = null;
    let thumbnailUrl: string | null = null;

    if (!resolvedName) {
      setLookingUp(true);
      try {
        const info = await lookupGame(pid);
        resolvedName = info.name;
        universeId = info.universeId;
        thumbnailUrl = info.thumbnailUrl;
      } catch {
        resolvedName = `Place ${pid}`;
      } finally {
        setLookingUp(false);
      }
    }

    await createGame({
      placeId: pid,
      universeId,
      name: resolvedName,
      thumbnailUrl,
    });
    setPlaceId("");
    setGameName("");
  };

  const openDetails = async (game: GameRecord) => {
    setDetailGame(game);
    setPublicServers([]);
    setLoadingServers(true);
    try {
      const list = await listPublicServers(game.placeId, 10);
      setPublicServers(list);
    } catch {
      setPublicServers([]);
    } finally {
      setLoadingServers(false);
    }
  };

  const handleAddPrivateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!psGameId || !psName.trim() || !psRef.trim()) return;
    await createPrivateServer({
      gameId: psGameId,
      name: psName.trim(),
      accessCodeRef: psRef.trim(),
    });
    setPsName("");
    setPsRef("");
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Game Center"
          subtitle="Catálogo de experiencias, favoritos, servidores públicos y servidores privados."
          action={
            <div className="dx-inline-actions">
              <Button
                size="sm"
                variant={tab === "catalog" ? "primary" : "secondary"}
                leftIcon={<Gamepad2 size={14} />}
                onClick={() => setTab("catalog")}
              >
                Catálogo ({games.length})
              </Button>
              <Button
                size="sm"
                variant={tab === "private" ? "primary" : "secondary"}
                leftIcon={<Server size={14} />}
                onClick={() => setTab("private")}
              >
                Servidores Privados ({privateServers.length})
              </Button>
            </div>
          }
        />
        <CardBody>
          {tab === "catalog" ? (
            <form onSubmit={handleAddGame} className="dx-toolbar">
              <Input
                type="number"
                placeholder="Place ID (ej. 2753915549)"
                value={placeId}
                onChange={(e) => setPlaceId(e.target.value)}
                required
              />
              <Input
                placeholder="Nombre (opcional, se consulta automáticamente)"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
              />
              <Button type="submit" variant="primary" loading={lookingUp} leftIcon={<Plus size={14} />}>
                Agregar experiencia
              </Button>
            </form>
          ) : (
            <form onSubmit={handleAddPrivateServer} className="dx-toolbar">
              <select
                className="dx-select"
                value={psGameId}
                onChange={(e) => setPsGameId(e.target.value)}
                required
              >
                <option value="">Selecciona experiencia...</option>
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Nombre del servidor privado"
                value={psName}
                onChange={(e) => setPsName(e.target.value)}
                required
              />
              <Input
                placeholder="URL o código de servidor privado"
                value={psRef}
                onChange={(e) => setPsRef(e.target.value)}
                required
              />
              <Button type="submit" variant="primary" leftIcon={<Plus size={14} />}>
                Guardar servidor
              </Button>
            </form>
          )}
        </CardBody>
      </Card>

      {tab === "catalog" ? (
        <>
          <Card>
            <CardBody>
              <div className="dx-toolbar">
                <Input
                  placeholder="Buscar por nombre o Place ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  leftIcon={<Search size={14} />}
                />
                <Button
                  size="sm"
                  variant={onlyFavorites ? "primary" : "secondary"}
                  leftIcon={<Star size={14} />}
                  onClick={() => setOnlyFavorites((v) => !v)}
                >
                  Solo favoritos
                </Button>
              </div>
            </CardBody>
          </Card>

          {filteredGames.length === 0 ? (
            <EmptyState
              icon={<Gamepad2 size={28} />}
              title="Sin experiencias guardadas"
              description="Agrega un Place ID de Roblox para crear tu catálogo local de experiencias."
            />
          ) : (
            <div className="dx-accounts-grid">
              {filteredGames.map((g) => (
                <Card key={g.id}>
                  <CardBody>
                    <div className="dx-account-card__name">
                      <strong>{g.name}</strong>
                      <button
                        type="button"
                        className={`dx-star-btn ${g.isFavorite ? "dx-star-btn--active" : ""}`}
                        onClick={() => toggleFavorite(g.id)}
                        aria-label="Favorito"
                      >
                        <Star size={14} />
                      </button>
                    </div>
                    <p className="dx-muted-text" style={{ fontSize: 12, margin: "4px 0 10px" }}>
                      Place ID: {g.placeId}
                    </p>
                    <div className="dx-inline-actions">
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<Play size={13} />}
                        onClick={() => launchExperience({ placeId: g.placeId, gameName: g.name })}
                      >
                        Jugar
                      </Button>
                      <Button size="sm" variant="secondary" leftIcon={<Eye size={13} />} onClick={() => openDetails(g)}>
                        Detalles
                      </Button>
                      <Button size="sm" variant="ghost" leftIcon={<Trash2 size={13} />} onClick={() => deleteGame(g.id)}>
                        Eliminar
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : privateServers.length === 0 ? (
        <EmptyState
          icon={<Server size={28} />}
          title="Sin servidores privados registrados"
          description="Agrega enlaces oficiales o códigos de servidores privados vinculados a tus experiencias."
        />
      ) : (
        <Card>
          <CardBody>
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Experiencia</th>
                    <th>Referencia / Enlace</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {privateServers.map((ps) => {
                    const g = games.find((x) => x.id === ps.gameId);
                    const refVal = ps.accessCodeRef ?? "";
                    const isUrl = refVal.startsWith("http");
                    return (
                      <tr key={ps.id}>
                        <td><strong>{ps.name}</strong></td>
                        <td>{g?.name ?? "—"}</td>
                        <td>
                          {isUrl ? (
                            <a href={refVal} target="_blank" rel="noreferrer" className="dx-link-inline">
                              Abrir enlace <ExternalLink size={12} />
                            </a>
                          ) : (
                            <code>{refVal || "—"}</code>
                          )}
                        </td>
                        <td>
                          <div className="dx-inline-actions">
                            {g && (
                              <Button
                                size="sm"
                                variant="primary"
                                leftIcon={<Play size={13} />}
                                onClick={() =>
                                  launchExperience({
                                    placeId: g.placeId,
                                    gameName: g.name,
                                    privateServerId: ps.id,
                                  })
                                }
                              >
                                Unirse
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              leftIcon={<Trash2 size={13} />}
                              onClick={() => deletePrivateServer(ps.id)}
                            >
                              Eliminar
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

      <Modal
        open={Boolean(detailGame)}
        title={detailGame ? detailGame.name : "Detalles del juego"}
        onClose={() => setDetailGame(null)}
      >
        {detailGame && (
          <div className="dx-form-stack">
            <div className="dx-details-list">
              <div><strong>Place ID:</strong> {detailGame.placeId}</div>
              <div><strong>Universe ID:</strong> {detailGame.universeId ?? "—"}</div>
              <div>
                <a
                  href={`https://www.roblox.com/games/${detailGame.placeId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="dx-link-inline"
                >
                  Abrir página de la experiencia en Roblox <ExternalLink size={12} />
                </a>
              </div>
            </div>
            <h3 style={{ margin: "12px 0 6px", fontSize: 14 }}>Servidores públicos disponibles</h3>
            {loadingServers ? (
              <p className="dx-muted-text">Consultando servidores públicos...</p>
            ) : publicServers.length === 0 ? (
              <p className="dx-muted-text">No se encontraron servidores públicos o sin conexión.</p>
            ) : (
              <div className="dx-details-list">
                {publicServers.slice(0, 6).map((srv) => (
                  <div key={srv.jobId} className="dx-inline-actions">
                    <Badge variant="info">
                      {srv.playing}/{srv.maxPlayers}
                    </Badge>
                    <span className="dx-muted-text" style={{ fontSize: 12 }}>
                      Ping: {srv.ping ?? "—"} ms
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        launchExperience({
                          placeId: detailGame.placeId,
                          gameName: detailGame.name,
                          jobId: srv.jobId,
                        })
                      }
                    >
                      Unirse
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
