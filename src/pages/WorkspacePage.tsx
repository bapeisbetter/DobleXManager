import React, { useMemo, useState } from "react";
import {
  LayoutGrid,
  Monitor,
  Plus,
  RotateCcw,
  Save,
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
} from "@/components";
import { useProcesses, useWorkspace } from "@/hooks/useAppStore";

export const WorkspacePage: React.FC = () => {
  const {
    monitors,
    workspaceProfiles,
    applyGridLayout,
    restorePreviousLayout,
    createWorkspaceProfile,
    deleteWorkspaceProfile,
  } = useWorkspace();
  const { supervisedInstances } = useProcesses();

  const [cols, setCols] = useState<number>(2);
  const [rows, setRows] = useState<number>(2);
  const [gap, setGap] = useState<number>(8);
  const [margin, setMargin] = useState<number>(8);
  const [monitorIndex, setMonitorIndex] = useState<number>(0);
  const [spanAllMonitors, setSpanAllMonitors] = useState<boolean>(false);

  const [profileName, setProfileName] = useState("");
  const [profileDesc, setProfileDesc] = useState("");

  const previewCells = useMemo(() => {
    const safeCols = Math.max(1, Math.min(6, cols));
    const safeRows = Math.max(1, Math.min(4, rows));
    const items: Array<{ key: string; x: number; y: number; w: number; h: number; idx: number }> = [];
    const totalW = 360;
    const totalH = 190;
    const m = Math.min(18, Math.max(4, margin * 0.5));
    const g = Math.min(12, Math.max(2, gap * 0.5));
    const cellW = (totalW - m * 2 - g * (safeCols - 1)) / safeCols;
    const cellH = (totalH - m * 2 - g * (safeRows - 1)) / safeRows;
    let idx = 1;
    for (let r = 0; r < safeRows; r += 1) {
      for (let c = 0; c < safeCols; c += 1) {
        items.push({
          key: `${r}-${c}`,
          x: m + c * (cellW + g),
          y: m + r * (cellH + g),
          w: cellW,
          h: cellH,
          idx,
        });
        idx += 1;
      }
    }
    return items;
  }, [cols, rows, gap, margin]);

  const handleApply = async () => {
    await applyGridLayout({
      cols,
      rows,
      gap,
      margin,
      monitorIndex: spanAllMonitors ? undefined : monitorIndex,
      spanAllMonitors,
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    await createWorkspaceProfile({
      name: profileName.trim(),
      description: profileDesc.trim() || null,
      expectedWindows: cols * rows,
      layoutMode: "grid",
      cols,
      rows,
      monitorIndex: spanAllMonitors ? null : monitorIndex,
      spanAllMonitors,
      gap,
      margin,
    });
    setProfileName("");
    setProfileDesc("");
  };

  return (
    <div className="dx-page-stack">
      <div className="dx-two-col">
        <Card>
          <CardHeader
            title="Configurador de Cuadrícula Win32"
            subtitle={`${supervisedInstances.length} ventana(s) Roblox detectada(s)`}
            action={
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RotateCcw size={14} />}
                onClick={() => void restorePreviousLayout()}
              >
                Restaurar posiciones
              </Button>
            }
          />
          <CardBody>
            <div className="dx-form-grid">
              <Input
                label="Columnas"
                type="number"
                min={1}
                max={6}
                value={String(cols)}
                onChange={(e) => setCols(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
              />
              <Input
                label="Filas"
                type="number"
                min={1}
                max={4}
                value={String(rows)}
                onChange={(e) => setRows(Math.max(1, Math.min(4, Number(e.target.value) || 1)))}
              />
              <Input
                label="Separación (gap px)"
                type="number"
                min={0}
                max={64}
                value={String(gap)}
                onChange={(e) => setGap(Math.max(0, Number(e.target.value) || 0))}
              />
              <Input
                label="Margen exterior (px)"
                type="number"
                min={0}
                max={64}
                value={String(margin)}
                onChange={(e) => setMargin(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>

            <div className="dx-form-stack" style={{ marginTop: 12 }}>
              <label className="dx-field-label">
                Monitor destino
                <select
                  className="dx-select"
                  disabled={spanAllMonitors}
                  value={monitorIndex}
                  onChange={(e) => setMonitorIndex(Number(e.target.value))}
                >
                  {monitors.map((m) => (
                    <option key={m.index} value={m.index}>
                      Monitor #{m.index + 1} ({m.workArea.right - m.workArea.left}×
                      {m.workArea.bottom - m.workArea.top}) {m.isPrimary ? "· Principal" : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="dx-checkbox-inline">
                <input
                  type="checkbox"
                  checked={spanAllMonitors}
                  onChange={(e) => setSpanAllMonitors(e.target.checked)}
                />
                <span>Distribuir entre todos los monitores detectados ({monitors.length})</span>
              </label>

              <div className="dx-inline-actions" style={{ marginTop: 6 }}>
                <Button
                  variant="primary"
                  leftIcon={<LayoutGrid size={15} />}
                  onClick={() => void handleApply()}
                >
                  Aplicar acomodo Win32
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Vista Previa de Distribución"
            subtitle={`Grid ${cols}×${rows} · ${cols * rows} ranuras`}
          />
          <CardBody>
            <svg
              viewBox="0 0 360 190"
              className="dx-workspace-preview"
              role="img"
              aria-label={`Vista previa de cuadrícula ${cols} por ${rows}`}
            >
              <rect
                x="1"
                y="1"
                width="358"
                height="188"
                rx="10"
                fill="#0C0A12"
                stroke="#2D263D"
                strokeWidth="1.5"
              />
              {previewCells.map((cell) => (
                <g key={cell.key}>
                  <rect
                    x={cell.x}
                    y={cell.y}
                    width={cell.w}
                    height={cell.h}
                    rx="6"
                    fill="rgba(139, 53, 232, 0.16)"
                    stroke="#8B35E8"
                    strokeWidth="1.3"
                  />
                  <text
                    x={cell.x + cell.w / 2}
                    y={cell.y + cell.h / 2 + 4}
                    textAnchor="middle"
                    fill="#E5E1F2"
                    fontSize="12"
                    fontWeight="600"
                  >
                    Ventana #{cell.idx}
                  </text>
                </g>
              ))}
            </svg>

            <div className="dx-monitor-list" style={{ marginTop: 12 }}>
              {monitors.map((m) => (
                <div key={m.index} className="dx-monitor-chip">
                  <Monitor size={14} color="var(--accent-primary)" />
                  <span>
                    #{m.index + 1} · {m.workArea.right - m.workArea.left}×
                    {m.workArea.bottom - m.workArea.top}
                  </span>
                  {m.isPrimary && <Badge variant="accent">Principal</Badge>}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="dx-two-col">
        <Card>
          <CardHeader
            title="Guardar Perfil de Workspace"
            subtitle="Persistencia en SQLite (tabla workspace_profiles)"
          />
          <CardBody>
            <form className="dx-form-stack" onSubmit={(e) => void handleSaveProfile(e)}>
              <Input
                label="Nombre del perfil"
                placeholder="Ej. Cuadrícula 2×2 Monitor Principal"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                required
              />
              <Input
                label="Descripción (opcional)"
                placeholder="Notas de uso o resolución"
                value={profileDesc}
                onChange={(e) => setProfileDesc(e.target.value)}
              />
              <Button type="submit" variant="primary" leftIcon={<Save size={14} />}>
                Guardar perfil actual ({cols}×{rows})
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Perfiles Guardados"
            subtitle={`${workspaceProfiles.length} perfil(es) disponibles`}
          />
          <CardBody>
            {workspaceProfiles.length === 0 ? (
              <EmptyState
                icon={<Plus size={22} />}
                title="Sin perfiles de workspace"
                description="Guarda tus configuraciones de cuadrícula para aplicarlas en un clic."
              />
            ) : (
              <div className="dx-profile-list">
                {workspaceProfiles.map((prof) => (
                  <div key={prof.id} className="dx-profile-row">
                    <div>
                      <strong>{prof.name}</strong>
                      <div className="dx-cell-sub">
                        {prof.cols ?? "Auto"}×{prof.rows ?? "Auto"} · Gap {prof.gap}px · Margen{" "}
                        {prof.margin}px {prof.spanAllMonitors ? "· Multi-monitor" : ""}
                      </div>
                    </div>
                    <div className="dx-inline-actions">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void applyGridLayout({
                            cols: prof.cols ?? undefined,
                            rows: prof.rows ?? undefined,
                            gap: prof.gap,
                            margin: prof.margin,
                            monitorIndex: prof.monitorIndex ?? undefined,
                            spanAllMonitors: prof.spanAllMonitors,
                          })
                        }
                      >
                        Aplicar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Eliminar perfil ${prof.name}`}
                        leftIcon={<Trash2 size={13} />}
                        onClick={() => void deleteWorkspaceProfile(prof.id)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
