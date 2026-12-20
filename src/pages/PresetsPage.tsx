import React, { useEffect, useState } from "react";
import { Copy, Download, Play, Plus, Sliders, Trash2, Upload } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Modal } from "@/components";
import * as api from "@/services/tauriClient";
import { useNotifications } from "@/stores/NotificationStore";
import { useSettings } from "@/stores/SettingsStore";
import type { PresetRecord } from "@/types/backend";

interface PresetPayload {
  schema: string;
  pollIntervalMs: number;
  idleIntervalMs: number;
  pauseWhenMinimized: boolean;
  density: "comfortable" | "compact";
  theme: "dark" | "light";
  accentColor: string;
}

export const PresetsPage: React.FC = () => {
  const { pushNotification } = useNotifications();
  const {
    pollIntervalMs,
    idleIntervalMs,
    pauseWhenMinimized,
    density,
    theme,
    accentColor,
    updatePreference,
  } = useSettings();

  const [presets, setPresets] = useState<PresetRecord[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [previewPreset, setPreviewPreset] = useState<PresetRecord | null>(null);
  const [importJson, setImportJson] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  const loadPresets = async () => {
    const list = await api.listPresets();
    setPresets(list);
  };

  useEffect(() => {
    void loadPresets();
  }, []);

  const buildCurrentPayload = (): PresetPayload => ({
    schema: "doblexmanager-preset-v1-non-sensitive",
    pollIntervalMs,
    idleIntervalMs,
    pauseWhenMinimized,
    density,
    theme,
    accentColor,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await api.createPreset({
      name: name.trim(),
      description: description.trim() || null,
      payloadJson: JSON.stringify(buildCurrentPayload()),
    });
    setName("");
    setDescription("");
    await loadPresets();
    pushNotification("success", "Preset guardado", "Configuración no sensible capturada.");
  };

  const handleDuplicate = async (preset: PresetRecord) => {
    await api.createPreset({
      name: `${preset.name} (copia)`,
      description: preset.description,
      payloadJson: preset.payloadJson,
    });
    await loadPresets();
    pushNotification("info", "Preset duplicado", preset.name);
  };

  const handleDelete = async (id: string) => {
    await api.deletePreset(id);
    await loadPresets();
    pushNotification("info", "Preset eliminado", "El preset fue eliminado.");
  };

  const handleExport = (preset: PresetRecord) => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            name: preset.name,
            description: preset.description,
            payload: JSON.parse(preset.payloadJson),
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `preset-${preset.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(importJson);
      const presetName = typeof parsed.name === "string" ? parsed.name : "Preset importado";
      const payload = parsed.payload ?? parsed;
      // Strip any accidental sensitive keys
      delete payload.token;
      delete payload.access_token;
      delete payload.refresh_token;
      delete payload.cookie;
      await api.createPreset({
        name: presetName,
        description: typeof parsed.description === "string" ? parsed.description : "Importado JSON",
        payloadJson: JSON.stringify(payload),
      });
      setImportJson("");
      setImportOpen(false);
      await loadPresets();
      pushNotification("success", "Preset importado", presetName);
    } catch {
      pushNotification("error", "JSON inválido", "Revisa el formato del preset a importar.");
    }
  };

  const handleApplyPreset = async (preset: PresetRecord) => {
    try {
      const payload = JSON.parse(preset.payloadJson) as Partial<PresetPayload>;
      if (payload.pollIntervalMs) await updatePreference("poll_interval_ms", String(payload.pollIntervalMs));
      if (payload.idleIntervalMs) await updatePreference("idle_interval_ms", String(payload.idleIntervalMs));
      if (typeof payload.pauseWhenMinimized === "boolean") {
        await updatePreference("pause_when_minimized", String(payload.pauseWhenMinimized));
      }
      if (payload.density) await updatePreference("density", payload.density);
      if (payload.theme) await updatePreference("theme", payload.theme);
      if (payload.accentColor) await updatePreference("accent_color", payload.accentColor);
      setPreviewPreset(null);
      pushNotification("success", "Preset aplicado", `Se aplicó "${preset.name}".`);
    } catch (err) {
      pushNotification("error", "Error al aplicar preset", String(err));
    }
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Preset Manager"
          subtitle="Guarda y reutiliza perfiles de operación (rendimiento, apariencia y densidad) sin datos sensibles."
          action={
            <Button size="sm" variant="secondary" leftIcon={<Upload size={14} />} onClick={() => setImportOpen(true)}>
              Importar JSON
            </Button>
          }
        />
        <CardBody>
          <form onSubmit={handleCreate} className="dx-toolbar">
            <Input
              placeholder="Nombre del preset (ej. Bajo consumo, Multi-ventana)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              placeholder="Descripción breve"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Button type="submit" variant="primary" leftIcon={<Plus size={14} />}>
              Guardar configuración actual
            </Button>
          </form>
        </CardBody>
      </Card>

      {presets.length === 0 ? (
        <EmptyState
          icon={<Sliders size={28} />}
          title="No hay presets guardados"
          description="Captura tu configuración actual para alternar entre perfiles de trabajo en un clic."
        />
      ) : (
        <div className="dx-accounts-grid">
          {presets.map((preset) => (
            <Card key={preset.id}>
              <CardBody>
                <div className="dx-account-card__name">
                  <strong>{preset.name}</strong>
                  <Badge variant="info">No sensible</Badge>
                </div>
                <p className="dx-muted-text" style={{ margin: "6px 0 12px", fontSize: 13 }}>
                  {preset.description || "Sin descripción"}
                </p>
                <div className="dx-inline-actions">
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon={<Play size={13} />}
                    onClick={() => setPreviewPreset(preset)}
                  >
                    Vista previa / Aplicar
                  </Button>
                  <Button size="sm" variant="secondary" leftIcon={<Copy size={13} />} onClick={() => handleDuplicate(preset)}>
                    Duplicar
                  </Button>
                  <Button size="sm" variant="ghost" leftIcon={<Download size={13} />} onClick={() => handleExport(preset)}>
                    Exportar
                  </Button>
                  <Button size="sm" variant="ghost" leftIcon={<Trash2 size={13} />} onClick={() => handleDelete(preset.id)}>
                    Eliminar
                  </Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(previewPreset)}
        title={previewPreset ? `Aplicar preset: ${previewPreset.name}` : "Vista previa"}
        onClose={() => setPreviewPreset(null)}
      >
        {previewPreset && (
          <div className="dx-form-stack">
            <p className="dx-muted-text">Se aplicarán las siguientes preferencias (sin modificar cuentas ni tokens):</p>
            <pre className="dx-code-block">{JSON.stringify(JSON.parse(previewPreset.payloadJson), null, 2)}</pre>
            <div className="dx-modal-actions">
              <Button variant="ghost" onClick={() => setPreviewPreset(null)}>Cancelar</Button>
              <Button variant="primary" onClick={() => handleApplyPreset(previewPreset)}>Confirmar y aplicar</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={importOpen} title="Importar preset JSON" onClose={() => setImportOpen(false)}>
        <form onSubmit={handleImport} className="dx-form-stack">
          <textarea
            className="dx-textarea"
            rows={8}
            placeholder='{"name":"Mi Preset","payload":{"pollIntervalMs":3000,"theme":"dark"}}'
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            required
          />
          <div className="dx-modal-actions">
            <Button variant="ghost" onClick={() => setImportOpen(false)}>Cancelar</Button>
            <Button type="submit" variant="primary">Importar</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
