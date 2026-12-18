import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { Header } from "@/components/Header";
import { backendService } from "@/services/tauriClient";

describe("Header — búsqueda y cierre accesible", () => {
  it("muestra opciones con role='option' y cierra con Escape o click fuera", () => {
    const onNavigate = vi.fn();
    const onSearchChange = vi.fn();

    render(
      <div>
        <Header
          activeSection="dashboard"
          searchQuery="Log"
          backendMode="standalone"
          databaseReady={false}
          activeInstances={0}
          onSearchChange={onSearchChange}
          onNavigate={onNavigate}
        />
        <button type="button">Exterior</button>
      </div>
    );

    const searchInput = screen.getByRole("searchbox", { name: "Buscar sección" });
    fireEvent.focus(searchInput);

    const listbox = screen.getByRole("listbox", { name: "Resultados de navegación" });
    expect(within(listbox).getByRole("option", { name: /Logs/i })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "Resultados de navegación" })).not.toBeInTheDocument();

    fireEvent.focus(searchInput);
    expect(screen.getByRole("listbox", { name: "Resultados de navegación" })).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("button", { name: "Exterior" }));
    expect(screen.queryByRole("listbox", { name: "Resultados de navegación" })).not.toBeInTheDocument();
  });
});

describe("SettingsPage y LogsPage", () => {
  it("valida log_retention_limit inline y deshabilita Guardar cuando no cambia o es inválido", async () => {
    render(<App />);
    const sidebar = screen.getByRole("complementary", { name: "Navegación principal" });
    fireEvent.click(within(sidebar).getByRole("button", { name: /Settings/i }));

    const retentionInput = await screen.findByLabelText("Retención máxima de registros");
    const saveButton = screen.getByRole("button", { name: "Guardar" });

    // Sin cambios -> deshabilitado
    expect(saveButton).toBeDisabled();
    expect(screen.getByText("Fase 2 — Sin bloqueo en Fase 1")).toBeInTheDocument();

    // Valor inválido (< 50) -> error inline y botón deshabilitado
    fireEvent.change(retentionInput, { target: { value: "10" } });
    expect(screen.getByRole("alert")).toHaveTextContent("entre 50 y 2000");
    expect(saveButton).toBeDisabled();

    // Valor válido distinto -> botón habilitado
    fireEvent.change(retentionInput, { target: { value: "500" } });
    expect(saveButton).not.toBeDisabled();
  });

  it("filtra registros en LogsPage y abre modal de confirmación al limpiar", async () => {
    const spy = vi.spyOn(backendService, "getActivityLogs").mockResolvedValue([
      {
        id: "log-1",
        level: "info",
        category: "system",
        message: "Aplicación iniciada correctamente",
        createdAt: "2026-12-18T08:00:00Z",
      },
      {
        id: "log-2",
        level: "error",
        category: "processes",
        message: "Fallo de prueba en monitor",
        createdAt: "2026-12-18T08:01:00Z",
      },
    ]);

    render(<App />);
    const sidebar = screen.getByRole("complementary", { name: "Navegación principal" });
    fireEvent.click(within(sidebar).getByRole("button", { name: /Logs/i }));

    await waitFor(() => {
      expect(screen.getByText("Aplicación iniciada correctamente")).toBeInTheDocument();
      expect(screen.getByText("Fallo de prueba en monitor")).toBeInTheDocument();
    });

    const filterInput = screen.getByLabelText("Filtrar registros");
    fireEvent.change(filterInput, { target: { value: "monitor" } });
    expect(screen.queryByText("Aplicación iniciada correctamente")).not.toBeInTheDocument();
    expect(screen.getByText("Fallo de prueba en monitor")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Limpiar historial/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    spy.mockRestore();
  });
});
