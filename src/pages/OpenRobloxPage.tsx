import React, { useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Info, Play, ShieldCheck, User } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Input } from "@/components";
import { useAccounts } from "@/stores/AccountsStore";
import { useGames } from "@/stores/GamesStore";
import { useProcesses } from "@/stores/ProcessStore";

export const OpenRobloxPage: React.FC = () => {
  const { accounts, accountMetaMap } = useAccounts();
  const { games, privateServers } = useGames();
  const { launcherStatus, launchExperience } = useProcesses();

  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [selectedGameId, setSelectedGameId] = useState("");
  const [placeIdInput, setPlaceIdInput] = useState("");
  const [selectedPrivateServerId, setSelectedPrivateServerId] = useState("");
  const [jobIdInput, setJobIdInput] = useState("");
  const [launching, setLaunching] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );
  const selectedAccountMeta = selectedAccount ? accountMetaMap[selectedAccount.id] : undefined;

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? null,
    [games, selectedGameId],
  );

  const gamePrivateServers = useMemo(() => {
    const pid = selectedGame ? selectedGame.placeId : Number(placeIdInput) || 0;
    return privateServers.filter((ps) => {
      if (!pid) return true;
      const g = games.find((gm) => gm.id === ps.gameId);
      return g?.placeId === pid;
    });
  }, [privateServers, games, selectedGame, placeIdInput]);

  const effectivePlaceId = selectedGame ? selectedGame.placeId : Number(placeIdInput) || 0;

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectivePlaceId || effectivePlaceId <= 0) return;
    setLaunching(true);
    setLastResult(null);
    try {
      const res = await launchExperience({
        placeId: effectivePlaceId,
        gameName: selectedGame?.name ?? null,
        privateServerId: selectedPrivateServerId || null,
        jobId: jobIdInput.trim() || null,
      });
      setLastResult(
        `${res.message} (${res.uri})${
          selectedAccount ? ` · Perfil de referencia: @${selectedAccount.username}` : ""
        }`,
      );
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Lanzador Oficial (roblox://) integrado con Account Center"
          subtitle="Ejecuta experiencias mediante el protocolo oficial de Roblox con total transparencia sobre la sesión activa."
        />
        <CardBody>
          <div className="dx-alert-strip dx-alert-strip--info" style={{ marginBottom: 14 }}>
            <Info size={16} />
            <span>
              <strong>Separación de sesión:</strong> seleccionar un perfil aquí registra tu contexto de trabajo en DobleXManager, pero{" "}
              <strong>Roblox Player administra su propia sesión oficial</strong>. DobleXManager no inyecta cookies ni intercambia credenciales del cliente.
            </span>
          </div>

          {!launcherStatus?.robloxExePath && (
            <div className="dx-alert-strip dx-alert-strip--warning" style={{ marginBottom: 14 }}>
              <AlertTriangle size={16} />
              <span>
                No se detectó <code>RobloxPlayerBeta.exe</code> en las rutas estándar de Windows. Si Roblox no está instalado, el protocolo <code>roblox://</code> no responderá.
              </span>
            </div>
          )}

          <form onSubmit={handleLaunch} className="dx-form-stack">
            <label className="dx-field-label">
              Perfil de cuenta (referencia local / OAuth)
              <select
                className="dx-select"
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
              >
                <option value="">Ninguno (lanzamiento directo)</option>
                {accounts.map((acc) => {
                  const st = accountMetaMap[acc.id]?.oauthState ?? "local_only";
                  return (
                    <option key={acc.id} value={acc.id}>
                      @{acc.username} ({st === "authorized" ? "OAuth autorizado" : "Solo perfil local"})
                    </option>
                  );
                })}
              </select>
            </label>

            {selectedAccount && (
              <div className="dx-inline-actions">
                <Badge variant="neutral">
                  <User size={12} /> @{selectedAccount.username}
                </Badge>
                <Badge
                  variant={selectedAccountMeta?.oauthState === "authorized" ? "success" : "warning"}
                  dot
                >
                  <ShieldCheck size={12} />{" "}
                  {selectedAccountMeta?.oauthState === "authorized"
                    ? "Autorizado en DobleXManager (OAuth 2.0)"
                    : "Perfil local sin OAuth"}
                </Badge>
              </div>
            )}

            <label className="dx-field-label">
              Experiencia guardada (Game Center)
              <select
                className="dx-select"
                value={selectedGameId}
                onChange={(e) => {
                  setSelectedGameId(e.target.value);
                  const found = games.find((g) => g.id === e.target.value);
                  if (found) setPlaceIdInput(String(found.placeId));
                }}
              >
                <option value="">Ingresar Place ID manual</option>
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (Place ID: {g.placeId})
                  </option>
                ))}
              </select>
            </label>

            <Input
              label="Place ID"
              type="number"
              value={placeIdInput}
              onChange={(e) => {
                setPlaceIdInput(e.target.value);
                setSelectedGameId("");
              }}
              placeholder="Ej. 2753915549"
              required
            />

            <label className="dx-field-label">
              Servidor privado (opcional)
              <select
                className="dx-select"
                value={selectedPrivateServerId}
                onChange={(e) => setSelectedPrivateServerId(e.target.value)}
              >
                <option value="">Servidor público</option>
                {gamePrivateServers.map((ps) => (
                  <option key={ps.id} value={ps.id}>
                    {ps.name}
                  </option>
                ))}
              </select>
            </label>

            <Input
              label="Job ID / Game Instance ID (opcional)"
              value={jobIdInput}
              onChange={(e) => setJobIdInput(e.target.value)}
              placeholder="UUID del servidor público específico"
            />

            <div className="dx-inline-actions">
              <Button
                type="submit"
                variant="primary"
                loading={launching}
                disabled={!effectivePlaceId}
                leftIcon={<Play size={14} />}
              >
                Abrir en Roblox
              </Button>
              {effectivePlaceId > 0 && (
                <a
                  className="dx-link-inline"
                  href={`https://www.roblox.com/games/${effectivePlaceId}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ver en web <ExternalLink size={12} />
                </a>
              )}
            </div>
          </form>

          {lastResult && (
            <div className="dx-alert-strip dx-alert-strip--success" style={{ marginTop: 14 }}>
              <span>{lastResult}</span>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
};
