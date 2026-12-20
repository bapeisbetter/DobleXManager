import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import { NAV_ITEMS } from "@/app/navigation";
import * as api from "@/services/tauriClient";

describe("DobleXManager Phase 3 — Modules & OAuth Compliance", () => {
  it("expone las 16 secciones en los 4 grupos de navegación", () => {
    expect(NAV_ITEMS.length).toBe(16);
    const groups = new Set(NAV_ITEMS.map((i) => i.group));
    expect(groups).toEqual(new Set(["main", "management", "system", "application"]));
  });

  it("muestra estado OAuth real no configurado y transparencia en Account Center", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Accounts$/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Account Center & Autorización Oficial Roblox OAuth 2\.0/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/OAuth 2\.0 pendiente de Client ID/i)).toBeInTheDocument();
  });

  it("renderiza Groups, Presets, Diagnostics, Activity, Notifications, Updates y Settings 2.0", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /^Groups$/i }));
    await waitFor(() => expect(screen.getByText(/Crear grupo de cuentas/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^Presets$/i }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: /Preset Manager/i })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Diagnostics$/i }));
    await waitFor(() => expect(screen.getByText(/Backup & Restore Center/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^Activity$/i }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: /Activity Center/i })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Notifications$/i }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { level: 1, name: /Notification Center/i }),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Updates$/i }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: /Update Center/i })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Settings$/i }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { level: 1, name: /Configuración 2\.0/i }),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("tab", { name: /Accounts \/ OAuth/i }));
    await waitFor(() => expect(screen.getByText(/Roblox OAuth 2\.0 Client ID/i)).toBeInTheDocument());
  });

  it("muestra aviso de separación de sesión en Open Roblox", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Open Roblox$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Separación de sesión/i)).toBeInTheDocument();
    });
  });

  it("devuelve estado consistente de diagnóstico y actualización en modo standalone", async () => {
    const diag = await api.runSystemDiagnostics();
    expect(diag.appVersion).toBe("0.4.0");
    expect(diag.schemaVersion).toBe(4);
    expect(diag.checks.length).toBeGreaterThanOrEqual(2);

    const upd = await api.checkForUpdates();
    expect(upd.currentVersion).toBe("0.4.0");
    expect(upd.updateAvailable).toBe(false);
  });

  it("permite agregar un perfil local en 1 clic escribiendo solo @username", async () => {
    render(<App />);
    await screen.findByText(/CPU Total Roblox/i);

    fireEvent.click(screen.getByRole("button", { name: /^Accounts/i }));
    const quickInput = await screen.findByPlaceholderText(/Alta rápida: escribe solo @username/i);
    fireEvent.change(quickInput, { target: { value: "@QuickPlayer99" } });
    fireEvent.click(screen.getByRole("button", { name: /Buscar y agregar/i }));

    expect(await screen.findByText(/@QuickPlayer99/i)).toBeInTheDocument();
  });
});
