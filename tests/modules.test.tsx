import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import * as tauriClient from "@/services/tauriClient";

describe("Doble X Manager — Módulos v0.3.0-beta.1 y Polling Único", () => {
  beforeEach(() => {
    tauriClient.resetStandaloneStateForTests();
    vi.restoreAllMocks();
  });

  it("crea perfiles seguros de cuentas y grupos sin cookies ni contraseñas", async () => {
    render(<App />);
    await screen.findByText(/CPU Total Roblox/i);

    fireEvent.click(screen.getByRole("button", { name: /^Accounts/i }));
    expect(await screen.findByText(/Modo de perfiles seguro/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Agregar perfil/i }));
    const userInput = screen.getByPlaceholderText(/Ej\. Builderman/i);
    fireEvent.change(userInput, { target: { value: "TesterDX" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar perfil/i }));

    expect(await screen.findByText(/@TesterDX/i)).toBeInTheDocument();
  });

  it("crea experiencias, servidores privados y perfiles de workspace", async () => {
    render(<App />);
    await screen.findByText(/CPU Total Roblox/i);

    fireEvent.click(screen.getByRole("button", { name: /^Games/i }));
    fireEvent.click(screen.getByRole("button", { name: /Agregar por Place ID/i }));
    fireEvent.change(screen.getByPlaceholderText(/2753915549/i), {
      target: { value: "2753915549" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Nombre de la experiencia/i), {
      target: { value: "Blox Fruits" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Guardar$/i }));
    expect(await screen.findByText(/Blox Fruits/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Workspace/i }));
    fireEvent.change(screen.getByPlaceholderText(/Cuadrícula 2×2/i), {
      target: { value: "Grid 2x2 Principal" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar perfil actual/i }));
    expect(await screen.findByText(/Grid 2x2 Principal/i)).toBeInTheDocument();
  });

  it("ejecuta exactamente 1 scanRobloxProcesses por ciclo manual sin duplicación", async () => {
    const scanSpy = vi.spyOn(tauriClient, "scanRobloxProcesses");
    render(<App />);
    await screen.findByText(/CPU Total Roblox/i);

    scanSpy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Escanear ahora/i }));
    await screen.findByText(/Escaneo completado/i);

    expect(scanSpy).toHaveBeenCalledTimes(1);
  });
});
