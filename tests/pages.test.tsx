import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import App from "@/App";
import { resetStandaloneStateForTests } from "@/services/tauriClient";

describe("Doble X Manager — Settings (8 categorías) y Logs", () => {
  beforeEach(() => {
    resetStandaloneStateForTests();
  });

  it("permite recorrer las 8 categorías de Settings y restaurar por defecto", async () => {
    render(<App />);
    await screen.findByText(/CPU Total Roblox/i);

    fireEvent.click(screen.getByRole("button", { name: /^Settings/i }));
    const tabs = [
      "General",
      "Apariencia",
      "Monitorización",
      "Rendimiento",
      "Notificaciones",
      "Almacenamiento",
      "Seguridad",
      "Actualizaciones",
    ];
    for (const label of tabs) {
      const tab = screen.getByRole("tab", { name: new RegExp(label, "i") });
      fireEvent.click(tab);
      expect(tab).toHaveAttribute("aria-selected", "true");
    }

    fireEvent.click(screen.getByRole("tab", { name: /Almacenamiento/i }));
    expect(screen.getByText(/Crear respaldo consistente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Restaurar por defecto/i }));
    expect(await screen.findByText(/Configuración restaurada/i)).toBeInTheDocument();
  });
});
