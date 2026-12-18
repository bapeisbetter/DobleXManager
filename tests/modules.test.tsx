import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "@/App";
import { backendService } from "@/services/tauriClient";

describe("Doble X Manager — Módulos Fase 2/3", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("muestra cuentas, grupos y permite abrir modal de ingreso por cookie en AccountsPage", async () => {
    vi.spyOn(backendService, "listAccountGroups").mockResolvedValue([
      {
        id: "grp-1",
        name: "Main",
        colorHex: "#8B35E8",
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.spyOn(backendService, "listAccounts").mockResolvedValue([
      {
        id: "acc-1",
        username: "PlayerOne",
        displayName: "Player One",
        robloxUserId: 123456,
        groupId: "grp-1",
        status: "verified",
        hasCredential: true,
        notes: "Principal",
        avatarUrl: null,
        lastVerifiedAt: "2026-01-01T00:00:00Z",
        lastUsedAt: null,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /^Accounts$/i }));

    expect(await screen.findByText("Player One")).toBeInTheDocument();
    expect(screen.getByText(/Main \(1\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Ingreso por cookie/i }));
    expect(
      await screen.findByText(/Vincular cuenta mediante cookie \.ROBLOSECURITY/i)
    ).toBeInTheDocument();
  });

  it("permite seleccionar cuentas, elegir juego y lanzar en OpenRobloxPage", async () => {
    vi.spyOn(backendService, "listAccounts").mockResolvedValue([
      {
        id: "acc-1",
        username: "Runner1",
        displayName: "Runner One",
        robloxUserId: 777,
        groupId: null,
        status: "verified",
        hasCredential: true,
        notes: null,
        avatarUrl: null,
        lastVerifiedAt: null,
        lastUsedAt: null,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.spyOn(backendService, "listGames").mockResolvedValue([
      {
        id: "game-1",
        placeId: 4924922222,
        universeId: 1686885941,
        name: "Brookhaven RP",
        isFavorite: true,
        thumbnailUrl: null,
        lastPlayedAt: null,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    const launchSpy = vi
      .spyOn(backendService, "launchRobloxInstances")
      .mockResolvedValue([
        {
          accountId: "acc-1",
          username: "Runner1",
          success: true,
          pid: 44210,
          message: "Instancia lanzada correctamente.",
        },
      ]);

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /^Open Roblox$/i }));

    const accountBtn = await screen.findByRole("button", { name: /Runner One/i });
    fireEvent.click(accountBtn);

    const placeInput = screen.getByLabelText(/Place ID/i);
    fireEvent.change(placeInput, { target: { value: "4924922222" } });

    const launchBtn = screen.getByRole("button", { name: /Lanzar 1 instancia/i });
    fireEvent.click(launchBtn);

    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          accountIds: ["acc-1"],
          placeId: 4924922222,
        })
      );
    });

    expect(await screen.findByText(/Runner1 · PID 44210/i)).toBeInTheDocument();
  });

  it("muestra instancias supervisadas en OverviewPage y ejecuta Enfocar y Grid Win32", async () => {
    vi.spyOn(backendService, "listSupervisedInstances").mockResolvedValue([
      {
        pid: 8821,
        name: "RobloxPlayerBeta.exe",
        memoryMb: 512.4,
        cpuPercent: 7.5,
        runTimeSecs: 125,
        hasWindow: true,
        managed: true,
        accountId: "acc-1",
        accountUsername: "FarmAlt",
        gameId: "game-1",
        gameName: "Blox Fruits",
        placeId: 2753915549,
        privateServerId: null,
        privateServerName: null,
        launchedAt: "2026-01-01T00:00:00Z",
      },
    ]);
    const focusSpy = vi.spyOn(backendService, "focusInstance").mockResolvedValue(true);
    const gridSpy = vi.spyOn(backendService, "applyInstancesGridLayout").mockResolvedValue(1);

    render(<App />);

    // Dashboard live preview slot shows the active instance
    expect(await screen.findByText("FarmAlt")).toBeInTheDocument();
    expect(screen.getByText(/PID 8821/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Overview$/i }));
    expect(await screen.findByText("Blox Fruits")).toBeInTheDocument();
    expect(screen.getByText("512.4 MB")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Enfocar/i }));
    await waitFor(() => expect(focusSpy).toHaveBeenCalledWith(8821));

    fireEvent.click(screen.getByRole("button", { name: /Aplicar Grid/i }));
    await waitFor(() => expect(gridSpy).toHaveBeenCalledTimes(1));
  });

  it("muestra Games y Private Servers y mantiene Macros / Anti-AFK como Fase 4", async () => {
    vi.spyOn(backendService, "listGames").mockResolvedValue([
      {
        id: "g-1",
        placeId: 2753915549,
        universeId: 994732206,
        name: "Blox Fruits",
        isFavorite: true,
        thumbnailUrl: null,
        lastPlayedAt: null,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.spyOn(backendService, "listPrivateServers").mockResolvedValue([
      {
        id: "ps-1",
        gameId: "g-1",
        gameName: "Blox Fruits",
        placeId: 2753915549,
        name: "VIP Clan",
        accessCodeRef: "https://www.roblox.com/share?code=abc123&type=Server",
        notes: "Solo farmeo",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);

    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /^Games$/i }));
    expect(await screen.findByText("Blox Fruits")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Private Servers$/i }));
    expect(await screen.findByText("VIP Clan")).toBeInTheDocument();
    expect(screen.getByText("Share Link")).toBeInTheDocument();

    // Macros stays Phase 4 placeholder
    fireEvent.click(screen.getByRole("button", { name: /^Macros/i }));
    expect(await screen.findByText(/Planificado para Fase 4/i)).toBeInTheDocument();
  });

  it("abre el modal de confirmación de cierre cuando llega CloseRequested", async () => {
    let closeCb: ((payload: { activeInstances: number }) => void) | undefined;
    vi.spyOn(backendService, "onCloseConfirmationRequired").mockImplementation(async (cb) => {
      closeCb = cb;
      return () => {};
    });
    const confirmSpy = vi.spyOn(backendService, "confirmAppClose").mockResolvedValue();

    render(<App />);
    await screen.findByText(/Estado general del sistema/i);

    act(() => {
      closeCb?.({ activeInstances: 3 });
    });

    expect(
      await screen.findByText(/Instancias de Roblox activas/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Cerrar instancias y salir/i }));
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledWith(true));
  });
});
