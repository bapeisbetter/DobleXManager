import React, { useState } from "react";
import { CheckCircle2, Download, ExternalLink, RefreshCw } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader } from "@/components";
import * as api from "@/services/tauriClient";
import type { UpdateCheckResult } from "@/types/backend";

export const UpdatesPage: React.FC = () => {
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await api.checkForUpdates();
      setResult(res);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Update Center"
          subtitle="Comprobación manual de lanzamientos oficiales en GitHub Releases. Nunca instala cambios sin confirmación explícita."
          action={
            <Button
              size="sm"
              variant="primary"
              loading={checking}
              leftIcon={<RefreshCw size={14} />}
              onClick={handleCheck}
            >
              Comprobar actualizaciones
            </Button>
          }
        />
        <CardBody>
          <div className="dx-kpi-row">
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">Versión instalada</span>
              <strong>v{result?.currentVersion ?? "0.4.0"}</strong>
            </div>
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">Última versión publicada</span>
              <strong>{result?.latestVersion ? `v${result.latestVersion}` : "Sin comprobar"}</strong>
            </div>
            <div className="dx-kpi-tile">
              <span className="dx-muted-text">Estado</span>
              <Badge variant={result?.updateAvailable ? "warning" : "success"} dot>
                {result
                  ? result.updateAvailable
                    ? "Actualización disponible"
                    : "Actualizado"
                  : "Pendiente de comprobación"}
              </Badge>
            </div>
          </div>

          {result && (
            <div style={{ marginTop: 16 }}>
              <p>
                <CheckCircle2 size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                {result.statusMessage}
              </p>
              {result.changelog && (
                <pre className="dx-code-block" style={{ marginTop: 10 }}>
                  {result.changelog}
                </pre>
              )}
              {result.releaseUrl && (
                <div style={{ marginTop: 12 }}>
                  <a
                    href={result.releaseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="dx-btn dx-btn--secondary dx-btn--sm"
                  >
                    <Download size={14} /> Abrir GitHub Releases <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
};
