import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CheckSquare,
  Play,
  ShieldCheck,
  Square,
  Users,
  XCircle,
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
} from "@/components";
import { useAppStore } from "@/hooks/useAppStore";
import { backendService, extractErrorMessage } from "@/services/tauriClient";
import type { LaunchAccountResult } from "@/types/backend";

export const OpenRobloxPage: React.FC = () => {
  const {
    accounts,
    accountGroups,
    games,
    privateServers,
    multiInstanceStatus,
    launchPreset,
    setLaunchPreset,
    setActiveSection,
    refreshInstances,
    pushNotification,
  } = useAppStore();

  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [selectedGameId, setSelectedGameId] = useState<string>("");
  const [manualPlaceId, setManualPlaceId] = useState<string>("");
  const [selectedPrivateServerId, setSelectedPrivateServerId] = useState<string>("");
  const [jobId, setJobId] = useState<string>("");
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchResults, setLaunchResults] = useState<LaunchAccountResult[]>([]);

  // Apply preset when navigated from GamesPage or PrivateServersPage
  useEffect(() => {
    if (!launchPreset) return;
    if (launchPreset.gameId) {
      setSelectedGameId(launchPreset.gameId);
    }
    if (launchPreset.placeId) {
      setManualPlaceId(String(launchPreset.placeId));
    }
    if (launchPreset.privateServerId) {
      setSelectedPrivateServerId(launchPreset.privateServerId);
    }
    setLaunchPreset(null);
  }, [launchPreset, setLaunchPreset]);

  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (groupFilter === "all") return true;
      if (groupFilter === "ungrouped") return acc.groupId === null;
      return acc.groupId === groupFilter;
    });
  }, [accounts, groupFilter]);

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? null,
    [games, selectedGameId]
  );

  const availablePrivateServers = useMemo(() => {
    if (!selectedGameId) return privateServers;
    return privateServers.filter((ps) => ps.gameId === selectedGameId);
  }, [privateServers, selectedGameId]);

  const effectivePlaceId = useMemo(() => {
    if (selectedGame) return selectedGame.placeId;
    const parsed = Number.parseInt(manualPlaceId.trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [selectedGame, manualPlaceId]);

  const toggleAccount = (id: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllVisible = () => {
    const eligible = filteredAccounts.filter((a) => a.hasCredential).map((a) => a.id);
    setSelectedAccountIds(eligible);
  };

  const clearSelection = () => {
    setSelectedAccountIds([]);
  };

  const handleGameChange = (gameId: string) => {
    setSelectedGameId(gameId);
    setSelectedPrivateServerId("");
    const found = games.find((g) => g.id === gameId);
    if (found) {
      setManualPlaceId(String(found.placeId));
    }
  };

  const handleLaunch = async () => {
    if (selectedAccountIds.length === 0) {
      pushNotification({
        type: "warning",
        title: "Selecciona al menos una cuenta",
        message: "Marca una o más cuentas verificadas para iniciar.",
      });
      return;
    }
    if (effectivePlaceId <= 0) {
      pushNotification({
        type: "warning",
        title: "Place ID inválido",
        message: "Elige un juego guardado o ingresa un Place ID numérico válido.",
      });
      return;
    }

    setIsLaunching(true);
    setLaunchResults([]);
    try {
      const results = await backendService.launchRobloxInstances({
        accountIds: selectedAccountIds,
        placeId: effectivePlaceId,
        gameId: selectedGame?.id ?? null,
        gameName: selectedGame?.name ?? null,
        privateServerId: selectedPrivateServerId || null,
        jobId: selectedPrivateServerId ? null : jobId.trim() || null,
      });
      setLaunchResults(results);
      await refreshInstances();

      const okCount = results.filter((r) => r.success).length;
      const failCount = results.length - okCount;
      pushNotification({
        type: failCount === 0 ? "success" : okCount > 0 ? "warning" : "error",
        title: "Lanzamiento finalizado",
        message: `${okCount} instancia(s) iniciada(s), ${failCount} con error.`,
      });
    } catch (err) {
      pushNotification({
        type: "error",
        title: "Error al lanzar instancias",
        message: extractErrorMessage(err),
      });
    } finally {
      setIsLaunching(false);
    }
  };

  const gameOptions = useMemo(
    () => [
      { value: "", label: "Place ID manual..." },
      ...games.map((g) => ({ value: g.id, label: `${g.name} (${g.placeId})` })),
    ],
    [games]
  );

  const privateServerOptions = useMemo(
    () => [
      { value: "", label: "Servidor público (sin VIP)" },
      ...availablePrivateServers.map((ps) => ({
        value: ps.id,
        label: ps.gameName ? `${ps.name} — ${ps.gameName}` : ps.name,
      })),
    ],
    [availablePrivateServers]
  );

  const guardBadgeVariant =
    multiInstanceStatus?.guardState === "active"
      ? "success"
      : multiInstanceStatus?.guardState === "standalone"
      ? "neutral"
      : "warning";

  return (
    <>
      <Card>
        <CardHeader
          title="Estado del motor multi-instancia"
          subtitle="Mutex nativo de Windows (ROBLOX_singletonEvent / ROBLOX_singletonMutex) y binario detectado"
          action={
            <Badge variant={guardBadgeVariant} dot>
              <ShieldCheck size={12} aria-hidden="true" />
              Mutex: {multiInstanceStatus?.guardState ?? "desconocido"}
            </Badge>
          }
        />
        <CardBody>
          <div className="dx-status-list">
            <div className="dx-status-row">
              <span className="dx-status-row__label">Ejecutable RobloxPlayerBeta.exe</span>
              <span className="dx-status-row__value">
                {multiInstanceStatus?.robloxExePath ?? "No detectado en este entorno"}
              </span>
            </div>
            <div className="dx-status-row">
              <span className="dx-status-row__label">Instancias supervisadas activas</span>
              <span className="dx-status-row__value">
                {multiInstanceStatus?.activeSupervisedCount ?? 0}
              </span>
            </div>
          </div>
        </CardBody>
      </Card>

      <div className="dx-split-grid">
        <Card>
          <CardHeader
            title="1. Seleccionar cuentas"
            subtitle={`${selectedAccountIds.length} cuenta(s) seleccionada(s) para lanzamiento`}
            action={
              <div className="dx-actions-row">
                <Button variant="ghost" size="sm" onClick={selectAllVisible}>
                  Seleccionar todas
                </Button>
                <Button variant="ghost" size="sm" onClick={clearSelection}>
                  Limpiar
                </Button>
              </div>
            }
          />
          <CardBody>
            <div className="dx-pill-row" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`dx-chip-btn ${groupFilter === "all" ? "dx-chip-btn--active" : ""}`.trim()}
                onClick={() => setGroupFilter("all")}
              >
                Todas
              </button>
              <button
                type="button"
                className={`dx-chip-btn ${groupFilter === "ungrouped" ? "dx-chip-btn--active" : ""}`.trim()}
                onClick={() => setGroupFilter("ungrouped")}
              >
                Sin grupo
              </button>
              {accountGroups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`dx-chip-btn ${groupFilter === g.id ? "dx-chip-btn--active" : ""}`.trim()}
                  onClick={() => setGroupFilter(g.id)}
                >
                  <span className="dx-color-dot" style={{ backgroundColor: g.colorHex }} />
                  {g.name}
                </button>
              ))}
            </div>

            {filteredAccounts.length === 0 ? (
              <EmptyState
                icon={<Users size={20} />}
                title="No hay cuentas disponibles"
                description="Registra al menos una cuenta en el módulo Accounts antes de lanzar instancias."
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveSection("accounts")}
                  >
                    Ir a Accounts
                  </Button>
                }
              />
            ) : (
              <div className="dx-select-list">
                {filteredAccounts.map((acc) => {
                  const selected = selectedAccountIds.includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={!acc.hasCredential}
                      className={`dx-select-item ${selected ? "dx-select-item--selected" : ""}`.trim()}
                      onClick={() => toggleAccount(acc.id)}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {selected ? (
                          <CheckSquare size={16} color="var(--accent-primary)" />
                        ) : (
                          <Square size={16} color="var(--text-muted)" />
                        )}
                        <div style={{ textAlign: "left" }}>
                          <div style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: 13.5 }}>
                            {acc.displayName ?? acc.username}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            @{acc.username}
                          </div>
                        </div>
                      </div>
                      <Badge variant={acc.status === "verified" ? "success" : "warning"}>
                        {acc.hasCredential ? acc.status : "Sin cookie"}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="2. Destino y lanzamiento"
            subtitle="Elige experiencia, servidor privado o JobId específico"
          />
          <CardBody>
            <div className="dx-form-stack">
              <div>
                <span style={{ display: "block", fontSize: 12.5, marginBottom: 6, color: "var(--text-secondary)" }}>
                  Experiencia guardada
                </span>
                <Dropdown
                  ariaLabel="Experiencia guardada"
                  options={gameOptions}
                  value={selectedGameId}
                  onChange={handleGameChange}
                />
              </div>

              <Input
                label="Place ID"
                type="number"
                placeholder="Ej. 4924922222"
                value={manualPlaceId}
                onChange={(e) => {
                  setSelectedGameId("");
                  setManualPlaceId(e.target.value);
                }}
              />

              <div>
                <span style={{ display: "block", fontSize: 12.5, marginBottom: 6, color: "var(--text-secondary)" }}>
                  Servidor privado vinculado (opcional)
                </span>
                <Dropdown
                  ariaLabel="Servidor privado"
                  options={privateServerOptions}
                  value={selectedPrivateServerId}
                  onChange={setSelectedPrivateServerId}
                />
              </div>

              {!selectedPrivateServerId && (
                <Input
                  label="Job ID de servidor público (opcional)"
                  placeholder="UUID del servidor específico"
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                />
              )}

              <Button
                variant="primary"
                loading={isLaunching}
                disabled={isLaunching || selectedAccountIds.length === 0 || effectivePlaceId <= 0}
                leftIcon={<Play size={15} />}
                onClick={() => void handleLaunch()}
              >
                Lanzar {selectedAccountIds.length > 0 ? `${selectedAccountIds.length} instancia(s)` : "Roblox"}
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>

      {launchResults.length > 0 && (
        <Card>
          <CardHeader
            title="Resultado del lanzamiento"
            subtitle="Estado individual por cuenta y PID asignado por Windows"
            action={
              <Button variant="ghost" size="sm" onClick={() => setActiveSection("overview")}>
                Ver en Overview
              </Button>
            }
          />
          <CardBody>
            <div className="dx-activity-list">
              {launchResults.map((res) => (
                <div key={res.accountId} className="dx-activity-item">
                  <div className="dx-activity-item__main">
                    <span className="dx-activity-item__msg">
                      {res.username} {res.pid ? `· PID ${res.pid}` : ""}
                    </span>
                    <span className="dx-activity-item__meta">{res.message}</span>
                  </div>
                  <Badge variant={res.success ? "success" : "danger"}>
                    {res.success ? (
                      <CheckCircle2 size={12} aria-hidden="true" />
                    ) : (
                      <XCircle size={12} aria-hidden="true" />
                    )}
                    {res.success ? "Iniciada" : "Error"}
                  </Badge>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </>
  );
};
