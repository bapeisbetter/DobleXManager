import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import App from "@/App";
import { resetStandaloneStateForTests } from "@/services/tauriClient";

describe("Doble X Manager — Navegación y Shell v0.3.0-beta.1", () => {
  beforeEach(() => {
    resetStandaloneStateForTests();
  });

  it("renderiza el Dashboard con gráficas históricas y sin Macros/Anti-AFK", async () => {
    render(<App />);
    expect(await screen.findByText(/CPU Total Roblox/i)).toBeInTheDocument();
    expect(screen.getByText(/Autotelemetría DobleXManager/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Macros/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Anti-AFK/i })).not.toBeInTheDocument();
  });

  it("navega por Workspace, Performance, Processes, Logs y Settings", async () => {
    render(<App />);
    await screen.findByText(/CPU Total Roblox/i);

    fireEvent.click(screen.getByRole("button", { name: /^Workspace$/i }));
    expect(await screen.findByText(/Configurador de Cuadrícula Win32/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Performance/i }));
    expect(await screen.findByText(/Controles de Polling Adaptativo/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Processes/i }));
    expect(await screen.findByRole("heading", { level: 1, name: /Process Manager 2\.0/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Logs/i }));
    expect(await screen.findByText(/Registro de Actividad Persistente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Settings/i }));
    expect(await screen.findByRole("tab", { name: /Seguridad/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Storage/i })).toBeInTheDocument();
  });
});
