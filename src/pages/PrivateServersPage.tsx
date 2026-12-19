import React, { useState } from "react";
import { Play, Plus, Server, Trash2 } from "lucide-react";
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
import { useGames, useProcesses } from "@/hooks/useAppStore";

export const PrivateServersPage: React.FC = () => {
  const { games, privateServers, createPrivateServer, deletePrivateServer } = useGames();
  const { launchExperience } = useProcesses();

  const [showAdd, setShowAdd] = useState(false);
  const [gameId, setGameId] = useState("");
  const [name, setName] = useState("");
  const [accessCodeRef, setAccessCodeRef] = useState("");
  const [notes, setNotes] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameId || !name.trim() || !accessCodeRef.trim()) return;
    await createPrivateServer({
      gameId,
      name: name.trim(),
      accessCodeRef: accessCodeRef.trim(),
      notes: notes.trim() || null,
    });
    setName("");
    setAccessCodeRef("");
    setNotes("");
    setShowAdd(false);
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-toolbar">
        <div className="dx-cell-sub">
          {privateServers.length} servidor(es) privado(s) vinculado(s) a tus experiencias.
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={games.length === 0}
          leftIcon={<Plus size={14} />}
          onClick={() => {
            setGameId(games[0]?.id ?? "");
            setShowAdd(true);
          }}
        >
          Nuevo servidor privado
        </Button>
      </div>

      {privateServers.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<Server size={26} />}
              title="Sin servidores privados registrados"
              description={
                games.length === 0
                  ? "Primero agrega una experiencia en la sección Games para vincular servidores privados."
                  : "Registra códigos o enlaces de acceso de tus servidores privados."
              }
            />
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Servidores Privados" subtitle="Lanzamiento directo vía protocolo oficial" />
          <CardBody>
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Experiencia</th>
                    <th>Notas</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {privateServers.map((ps) => (
                    <tr key={ps.id}>
                      <td>
                        <strong>{ps.name}</strong>
                      </td>
                      <td>
                        <Badge variant="accent">{ps.gameName || "Experiencia"}</Badge>
                      </td>
                      <td>{ps.notes || "—"}</td>
                      <td>
                        <div className="dx-inline-actions">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!ps.placeId}
                            leftIcon={<Play size={13} />}
                            onClick={() => {
                              if (ps.placeId) {
                                void launchExperience({
                                  placeId: ps.placeId,
                                  gameName: ps.gameName,
                                  privateServerId: ps.id,
                                });
                              }
                            }}
                          >
                            Abrir
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar servidor ${ps.name}`}
                            leftIcon={<Trash2 size={13} />}
                            onClick={() => void deletePrivateServer(ps.id)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <Modal open={showAdd} title="Registrar servidor privado" onClose={() => setShowAdd(false)}>
        <form className="dx-form-stack" onSubmit={(e) => void handleCreate(e)}>
          <label className="dx-field-label">
            Experiencia
            <select
              className="dx-select"
              value={gameId}
              onChange={(e) => setGameId(e.target.value)}
              required
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.placeId})
                </option>
              ))}
            </select>
          </label>
          <Input
            label="Nombre descriptivo"
            placeholder="Ej. Servidor Privado Principal"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Enlace o código de acceso"
            placeholder="https://www.roblox.com/share?code=... o privateServerLinkCode"
            value={accessCodeRef}
            onChange={(e) => setAccessCodeRef(e.target.value)}
            required
          />
          <Input
            label="Notas (opcional)"
            placeholder="Dueño o propósito del servidor"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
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
    </div>
  );
};
