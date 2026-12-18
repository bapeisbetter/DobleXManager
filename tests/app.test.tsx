import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "@/App";

describe("Doble X Manager — Navegación y Dashboard (Fase 1)", () => {
  it("renderiza las 10 secciones del Sidebar y el Dashboard con valores reales en cero", async () => {
    render(<App />);

    const sidebar = screen.getByRole("complementary", { name: "Navegación principal" });
    const expectedSections = [
      "Dashboard",
      "Open Roblox",
      "Accounts",
      "Overview",
      "Games",
      "Private Servers",
      "Macros",
      "Anti-AFK",
      "Logs",
      "Settings",
    ];

    for (const section of expectedSections) {
      expect(within(sidebar).getByText(section)).toBeInTheDocument();
    }

    await waitFor(() => {
      expect(screen.getByText("Estado general del sistema")).toBeInTheDocument();
    });

    expect(screen.getByText("Cuentas registradas")).toBeInTheDocument();
    expect(screen.getByText("Instancias activas")).toBeInTheDocument();
    expect(screen.getByText("Espacio de previsualización de instancias")).toBeInTheDocument();
  });

  it("navega entre secciones sin recargas y muestra estados vacíos honestos", async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Estado general del sistema")).toBeInTheDocument();
    });

    const sidebar = screen.getByRole("complementary", { name: "Navegación principal" });

    fireEvent.click(within(sidebar).getByRole("button", { name: /Accounts/i }));
    expect(screen.getByText("Sin cuentas registradas")).toBeInTheDocument();

    fireEvent.click(within(sidebar).getByRole("button", { name: /Logs/i }));
    expect(screen.getByText("Registro de actividad local")).toBeInTheDocument();

    fireEvent.click(within(sidebar).getByRole("button", { name: /Settings/i }));
    expect(screen.getByText("Preferencias de Fase 1")).toBeInTheDocument();
  });
});
