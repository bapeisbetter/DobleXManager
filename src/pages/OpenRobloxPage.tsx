import React, { useMemo, useState } from "react";
import { ExternalLink, Play, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Input } from "@/components";
import { useGames, useProcesses } from "@/hooks/useAppStore";

export const OpenRobloxPage: React.FC = () => {
  const { games, privateServers } = useGames();
  const { launcherStatus, launchExperience } = useProcesses();

  const [selectedGameId, setSelectedGameId] = useState<string>("");
  const [manualPlaceId, setManualPlaceId] = useState<string>("");
  const [privateServerId, setPrivateServerId] = useState<string>("");
  const [jobId, setJobId] = useState<string>("");
  const [launching, setLaunching] = useState(false);
  const [lastResult, setLastResult] = useState<{ uri: string; message: string } | null>(null);

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? null,
    [games, selectedGameId],
  );

  const matchingPrivateServers = useMemo(() => {
    if (!selectedGameId) return privateServers;
    return privateServers.filter((ps) => ps.gameId === selectedGameId);
  }, [privateServers, selectedGameId]);

  const effectivePlaceId = selectedGame ? selectedGame.placeId : Number(manualPlaceId.trim());

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(effectivePlaceId) || effectivePlaceId <= 0) return;
    setLaunching(true);
    try {
      const res = await launchExperience({
        placeId: effectivePlaceId,
        gameName: selectedGame?.name ?? null,
        privateServerId: privateServerId || null,
        jobId: jobId.trim() || null,
      });
      setLastResult({ uri: res.uri, message: res.message });
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-security-callout">
        <ShieldCheck size={16} color="#22C55E" />
        <span>
          <strong>Lanzamiento oficial seguro:</strong> DobleXManager inicia experiencias únicamente
          mediante el protocolo oficial <code>roblox://</code> del cliente instalado, sin evadir
          mutex ni manipular cookies de sesión.
        </span>
      </div>

      <div className="dx-two-col">
        <Card>
          <CardHeader
            title="Lanzar Experiencia de Roblox"
            subtitle="Selecciona un juego del catálogo o escribe un Place ID"
            action={
              <Badge variant="success">
                {launcherStatus?.launchMode ?? "official_protocol_uri"}
              </Badge>
            }
          />
          <CardBody>
            <form className="dx-form-stack" onSubmit={(e) => void handleLaunch(e)}>
              <label className="dx-field-label">
                Experiencia guardada
                <select
                  className="dx-select"
                  value={selectedGameId}
                  onChange={(e) => {
                    setSelectedGameId(e.target.value);
                    setPrivateServerId("");
                  }}
                >
                  <option value="">— Ingresar Place ID manual —</option>
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} (Place ID: {g.placeId})
                    </option>
                  ))}
                </select>
              </label>

              {!selectedGame && (
                <Input
                  label="Place ID de Roblox"
                  type="number"
                  placeholder="Ej. 2753915549"
                  value={manualPlaceId}
                  onChange={(e) => setManualPlaceId(e.target.value)}
                  required
                />
              )}

              <label className="dx-field-label">
                Servidor privado (opcional)
                <select
                  className="dx-select"
                  value={privateServerId}
                  onChange={(e) => setPrivateServerId(e.target.value)}
                >
                  <option value="">Servidor público automático</option>
                  {matchingPrivateServers.map((ps) => (
                    <option key={ps.id} value={ps.id}>
                      {ps.name} {ps.gameName ? `(${ps.gameName})` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <Input
                label="Job ID / Game Instance ID (opcional)"
                placeholder="UUID de servidor público específico"
                value={jobId}
                onChange={(e) => setJobId(e.target.value)}
              />

              <div className="dx-inline-actions">
                <Button
                  type="submit"
                  variant="primary"
                  loading={launching}
                  disabled={!Number.isFinite(effectivePlaceId) || effectivePlaceId <= 0}
                  leftIcon={<Play size={15} />}
                >
                  Abrir con protocolo oficial
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Estado del Entorno Roblox"
            subtitle="Detección local en Windows y resultado del último lanzamiento"
          />
          <CardBody>
            <div className="dx-meta-list">
              <div className="dx-meta-row">
                <span>Modo de lanzamiento</span>
                <strong>Protocolo oficial roblox://</strong>
              </div>
              <div className="dx-meta-row">
                <span>Cliente detectado</span>
                <span className="dx-cell-path">
                  {launcherStatus?.robloxExePath || "Se resolverá mediante asociación de Windows"}
                </span>
              </div>
              <div className="dx-meta-row">
                <span>Procesos detectados</span>
                <strong>{launcherStatus?.activeDetectedCount ?? 0}</strong>
              </div>
              <div className="dx-meta-row">
                <span>Instancias supervisadas</span>
                <strong>{launcherStatus?.activeSupervisedCount ?? 0}</strong>
              </div>
            </div>

            {lastResult && (
              <div className="dx-result-box" style={{ marginTop: 14 }}>
                <div className="dx-cell-main">
                  <ExternalLink size={14} color="var(--accent-primary)" />
                  <strong>URI generada:</strong>
                </div>
                <code className="dx-code-inline">{lastResult.uri}</code>
                <div className="dx-cell-sub">{lastResult.message}</div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
