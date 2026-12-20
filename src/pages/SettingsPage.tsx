import React, { useState } from "react";
import {
  Bell,
  Database,
  Gauge,
  KeyRound,
  LayoutGrid,
  Palette,
  RotateCcw,
  Settings,
  Shield,
} from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Input } from "@/components";
import { useAccounts } from "@/stores/AccountsStore";
import { useSettings } from "@/stores/SettingsStore";

type SettingsTab =
  | "general"
  | "appearance"
  | "performance"
  | "accounts"
  | "workspace"
  | "notifications"
  | "storage"
  | "security";

const TABS: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <Settings size={14} /> },
  { id: "appearance", label: "Apariencia", icon: <Palette size={14} /> },
  { id: "performance", label: "Rendimiento", icon: <Gauge size={14} /> },
  { id: "accounts", label: "Accounts / OAuth", icon: <KeyRound size={14} /> },
  { id: "workspace", label: "Workspace", icon: <LayoutGrid size={14} /> },
  { id: "notifications", label: "Notificaciones", icon: <Bell size={14} /> },
  { id: "storage", label: "Storage", icon: <Database size={14} /> },
  { id: "security", label: "Seguridad", icon: <Shield size={14} /> },
];

export const SettingsPage: React.FC = () => {
  const {
    getPref,
    autoScanEnabled,
    pollIntervalMs,
    idleIntervalMs,
    pauseWhenMinimized,
    historyLimit,
    confirmOnClose,
    notificationsEnabled,
    density,
    theme,
    accentColor,
    updatePreference,
    resetPreferences,
    createBackup,
  } = useSettings();
  const { oauthConfig, refreshOAuthConfig } = useAccounts();

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [clientIdDraft, setClientIdDraft] = useState(() => getPref("oauth_client_id", ""));
  const [redirectPortDraft, setRedirectPortDraft] = useState(() =>
    getPref("oauth_redirect_port", "48921"),
  );

  const handleSaveOAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePreference("oauth_client_id", clientIdDraft.trim());
    await updatePreference("oauth_redirect_port", redirectPortDraft.trim() || "48921");
    await refreshOAuthConfig();
  };

  return (
    <div className="dx-page">
      <Card>
        <CardHeader
          title="Configuración 2.0"
          subtitle="Todas las opciones se guardan en SQLite y se aplican en tiempo real."
          action={
            <Button size="sm" variant="ghost" leftIcon={<RotateCcw size={14} />} onClick={resetPreferences}>
              Restaurar por defecto
            </Button>
          }
        />
        <CardBody>
          <div className="dx-tabs-row" role="tablist">
            {TABS.map((t) => (
              <Button
                key={t.id}
                role="tab"
                aria-selected={activeTab === t.id}
                size="sm"
                variant={activeTab === t.id ? "primary" : "secondary"}
                leftIcon={t.icon}
                onClick={() => setActiveTab(t.id)}
              >
                {t.label}
              </Button>
            ))}
          </div>
        </CardBody>
      </Card>

      {activeTab === "general" && (
        <Card>
          <CardHeader title="General" subtitle="Comportamiento general de DobleXManager." />
          <CardBody>
            <div className="dx-settings-list">
              <label className="dx-setting-row">
                <span>Confirmar al cerrar si hay instancias activas</span>
                <input
                  type="checkbox"
                  checked={confirmOnClose}
                  onChange={(e) => updatePreference("confirm_on_close", String(e.target.checked))}
                />
              </label>
              <label className="dx-setting-row">
                <span>Idioma de interfaz</span>
                <select
                  className="dx-select"
                  value={getPref("language", "es")}
                  onChange={(e) => updatePreference("language", e.target.value)}
                >
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </label>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "appearance" && (
        <Card>
          <CardHeader title="Apariencia" subtitle="Tema oscuro/claro, color de acento y densidad." />
          <CardBody>
            <div className="dx-settings-list">
              <label className="dx-setting-row">
                <span>Tema visual</span>
                <select
                  className="dx-select"
                  value={theme}
                  onChange={(e) => updatePreference("theme", e.target.value)}
                >
                  <option value="dark">Oscuro (Default)</option>
                  <option value="light">Claro</option>
                </select>
              </label>
              <label className="dx-setting-row">
                <span>Densidad de interfaz</span>
                <select
                  className="dx-select"
                  value={density}
                  onChange={(e) => updatePreference("density", e.target.value)}
                >
                  <option value="comfortable">Cómoda</option>
                  <option value="compact">Compacta</option>
                </select>
              </label>
              <label className="dx-setting-row">
                <span>Color de acento</span>
                <div className="dx-color-row">
                  {["#7C3AED", "#2563EB", "#10B981", "#F59E0B", "#EC4899"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`dx-color-dot ${accentColor === c ? "dx-color-dot--active" : ""}`}
                      style={{ background: c }}
                      onClick={() => updatePreference("accent_color", c)}
                    />
                  ))}
                </div>
              </label>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "performance" && (
        <Card>
          <CardHeader title="Rendimiento y Polling Adaptativo" subtitle="Control del monitor centralizado." />
          <CardBody>
            <div className="dx-settings-list">
              <label className="dx-setting-row">
                <span>Escaneo automático centralizado</span>
                <input
                  type="checkbox"
                  checked={autoScanEnabled}
                  onChange={(e) => updatePreference("auto_scan_enabled", String(e.target.checked))}
                />
              </label>
              <label className="dx-setting-row">
                <span>Pausar escaneo cuando la ventana está minimizada</span>
                <input
                  type="checkbox"
                  checked={pauseWhenMinimized}
                  onChange={(e) =>
                    updatePreference("pause_when_minimized", String(e.target.checked))
                  }
                />
              </label>
              <label className="dx-setting-row">
                <span>Intervalo activo (ms)</span>
                <select
                  className="dx-select"
                  value={String(pollIntervalMs)}
                  onChange={(e) => updatePreference("poll_interval_ms", e.target.value)}
                >
                  <option value="2000">2000 ms</option>
                  <option value="3000">3000 ms (Recomendado)</option>
                  <option value="5000">5000 ms</option>
                  <option value="10000">10000 ms</option>
                </select>
              </label>
              <label className="dx-setting-row">
                <span>Intervalo inactivo (ms)</span>
                <select
                  className="dx-select"
                  value={String(idleIntervalMs)}
                  onChange={(e) => updatePreference("idle_interval_ms", e.target.value)}
                >
                  <option value="6000">6000 ms</option>
                  <option value="8000">8000 ms</option>
                  <option value="15000">15000 ms</option>
                </select>
              </label>
              <label className="dx-setting-row">
                <span>Límite de puntos históricos</span>
                <select
                  className="dx-select"
                  value={String(historyLimit)}
                  onChange={(e) => updatePreference("history_limit", e.target.value)}
                >
                  <option value="60">60</option>
                  <option value="120">120</option>
                  <option value="240">240</option>
                </select>
              </label>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "accounts" && (
        <Card>
          <CardHeader
            title="Accounts & Roblox OAuth 2.0 (PKCE)"
            subtitle="Configura tu aplicación registrada en Roblox Creator Dashboard (OAuth 2.0 Public Client con PKCE S256)."
          />
          <CardBody>
            <div className="dx-inline-actions" style={{ marginBottom: 12 }}>
              <Badge variant={oauthConfig?.configured ? "success" : "warning"} dot>
                {oauthConfig?.configured ? "Client ID configurado" : "Sin Client ID"}
              </Badge>
              <Badge variant="info">
                Redirect URI: {oauthConfig?.redirectUri ?? `http://127.0.0.1:${redirectPortDraft}/oauth/callback`}
              </Badge>
            </div>
            <form onSubmit={handleSaveOAuth} className="dx-form-stack">
              <Input
                label="Roblox OAuth 2.0 Client ID"
                value={clientIdDraft}
                onChange={(e) => setClientIdDraft(e.target.value)}
                placeholder="Pega aquí tu Client ID oficial de Roblox Open Cloud"
              />
              <Input
                label="Puerto local de callback (127.0.0.1)"
                type="number"
                value={redirectPortDraft}
                onChange={(e) => setRedirectPortDraft(e.target.value)}
              />
              <p className="dx-muted-text" style={{ fontSize: 12 }}>
                Registra exactamente <code>http://127.0.0.1:{redirectPortDraft || "48921"}/oauth/callback</code> como Redirect URI en tu app de Roblox Open Cloud con scopes <code>openid</code> y <code>profile</code>.
              </p>
              <div>
                <Button type="submit" variant="primary">
                  Guardar configuración OAuth
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {activeTab === "workspace" && (
        <Card>
          <CardHeader title="Workspace" subtitle="Preferencias predeterminadas de acomodo de ventanas." />
          <CardBody>
            <div className="dx-settings-list">
              <label className="dx-setting-row">
                <span>Espaciado predeterminado entre ventanas (px)</span>
                <select
                  className="dx-select"
                  value={getPref("workspace_default_gap", "8")}
                  onChange={(e) => updatePreference("workspace_default_gap", e.target.value)}
                >
                  <option value="0">0 px</option>
                  <option value="4">4 px</option>
                  <option value="8">8 px</option>
                  <option value="12">12 px</option>
                </select>
              </label>
              <label className="dx-setting-row">
                <span>Margen exterior predeterminado (px)</span>
                <select
                  className="dx-select"
                  value={getPref("workspace_default_margin", "8")}
                  onChange={(e) => updatePreference("workspace_default_margin", e.target.value)}
                >
                  <option value="0">0 px</option>
                  <option value="8">8 px</option>
                  <option value="16">16 px</option>
                </select>
              </label>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "notifications" && (
        <Card>
          <CardHeader title="Notificaciones" subtitle="Control global de avisos y alertas." />
          <CardBody>
            <div className="dx-settings-list">
              <label className="dx-setting-row">
                <span>Activar notificaciones visuales</span>
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) =>
                    updatePreference("notifications_enabled", String(e.target.checked))
                  }
                />
              </label>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "storage" && (
        <Card>
          <CardHeader title="Storage & Backups" subtitle="Base de datos SQLite en modo WAL y respaldos consistentes." />
          <CardBody>
            <div className="dx-inline-actions">
              <Button variant="primary" leftIcon={<Database size={14} />} onClick={createBackup}>
                Crear respaldo VACUUM INTO
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === "security" && (
        <Card>
          <CardHeader
            title="Seguridad y Cumplimiento Oficial"
            subtitle="Principios técnicos auditables aplicados en DobleXManager v0.4.0."
          />
          <CardBody>
            <ul className="dx-security-list">
              <li>Autorización oficial exclusiva vía Roblox OAuth 2.0 + PKCE (S256) y validación estricta de state CSRF.</li>
              <li>Almacenamiento cifrado de tokens mediante Windows DPAPI (CredentialVault), nunca en texto plano ni en logs.</li>
              <li>Prohibida la captura de cookies .ROBLOSECURITY, contraseñas, AuthTicket o bypass de mutex.</li>
              <li>Separación estricta entre perfil local, autorización OAuth en DobleXManager y sesión del cliente Roblox Player.</li>
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
};
