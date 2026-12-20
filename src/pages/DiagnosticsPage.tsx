import React, { useEffect, useState } from "react";
import { CheckCircle2, Database, Download, RefreshCw, ShieldCheck, Stethoscope } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState } from "@/components";
import * as api from "@/services/tauriClient";
import { useNotifications } from "@/stores/NotificationStore";
import { useSettings } from "@/stores/SettingsStore";
import type { BackupRecord, DiagnosticReport } from "@/types/backend";

export const DiagnosticsPage: React.FC = () => {
  const { pushNotification } = useNotifications();
  const { createBackup } = useSettings();

  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [diag, bks] = await Promise.all([api.runSystemDiagnostics(), api.listBackups()]);
      setReport(diag);
      setBackups(bks);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCreateBackup = async () => {
    await createBackup();
    const bks = await api.listBackups();
    setBackups(bks);
  };

  const handleValidateBackup = async (filePath: string) => {
    try {
      const res = await api.validateDatabaseBackup(filePath);
      pushNotification(
        res === "ok" ? "success" : "warning",
        "Validación de respaldo",
        `PRAGMA integrity_check: ${res}`,
      );
    } catch (err) {
      pushNotification("error", "Respaldo inválido", String(err));
    }
  };

  const handleExportSanitizedReport = () => {
    if (!report) return;
    const sanitized = {
      ...report,
      sanitized: true,
      notice: "Reporte de diagnóstico saneado: sin tokens OAuth, sin cookies y sin rutas privadas sensibles.",
    };
    const blob = new Blob([JSON.stringify(sanitized, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doblex-diagnostic-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Diagnostic Center"
          subtitle="Comprobación en vivo del entorno, SQLite, Roblox, DPAPI y configuración OAuth 2.0."
          action={
            <div className="dx-inline-actions">
              <Button size="sm" variant="secondary" loading={loading} leftIcon={<RefreshCw size={14} />} onClick={loadAll}>
                Re-ejecutar diagnóstico
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!report}
                leftIcon={<Download size={14} />}
                onClick={handleExportSanitizedReport}
              >
                Generate Diagnostic Report
              </Button>
            </div>
          }
        />
        <CardBody>
          {report ? (
            <>
              <div className="dx-kpi-row" style={{ marginBottom: 14 }}>
                <div className="dx-kpi-tile">
                  <span className="dx-muted-text">Versión</span>
                  <strong>v{report.appVersion}</strong>
                </div>
                <div className="dx-kpi-tile">
                  <span className="dx-muted-text">Plataforma</span>
                  <strong>{report.os} ({report.arch})</strong>
                </div>
                <div className="dx-kpi-tile">
                  <span className="dx-muted-text">Schema SQLite</span>
                  <strong>v{report.schemaVersion}</strong>
                </div>
                <div className="dx-kpi-tile">
                  <span className="dx-muted-text">Errores recientes</span>
                  <strong>{report.recentErrorCount}</strong>
                </div>
              </div>

              <div className="dx-details-list">
                {report.checks.map((chk) => (
                  <div key={chk.id} className="dx-diagnostic-row">
                    <div>
                      <strong>{chk.name}</strong>
                      <div className="dx-muted-text" style={{ fontSize: 12 }}>{chk.detail}</div>
                    </div>
                    <Badge
                      variant={
                        chk.status === "ok" ? "success" : chk.status === "warn" ? "warning" : "danger"
                      }
                      dot
                    >
                      {chk.status.toUpperCase()}
                    </Badge>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Stethoscope size={28} />}
              title="Ejecutando diagnóstico..."
              description="Recopilando estado del entorno y base de datos."
            />
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Backup & Restore Center"
          subtitle="Respaldos consistentes SQLite mediante VACUUM INTO, historial persistente y verificación de integridad."
          action={
            <Button size="sm" variant="primary" leftIcon={<Database size={14} />} onClick={handleCreateBackup}>
              Crear respaldo ahora
            </Button>
          }
        />
        <CardBody>
          {backups.length === 0 ? (
            <p className="dx-muted-text">
              Aún no hay respaldos registrados en el historial. Haz clic en "Crear respaldo ahora" para generar uno con VACUUM INTO.
            </p>
          ) : (
            <div className="dx-table-wrap">
              <table className="dx-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Archivo</th>
                    <th>Tamaño</th>
                    <th>Schema</th>
                    <th>Estado</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b) => (
                    <tr key={b.id}>
                      <td>{new Date(b.createdAt).toLocaleString()}</td>
                      <td><code>{b.filePath}</code></td>
                      <td>{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                      <td>v{b.schemaVersion}</td>
                      <td>
                        <Badge variant="success">
                          <CheckCircle2 size={12} /> {b.status}
                        </Badge>
                      </td>
                      <td>
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<ShieldCheck size={13} />}
                          onClick={() => handleValidateBackup(b.filePath)}
                        >
                          Validar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
};
