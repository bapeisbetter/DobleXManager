import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dropdown,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  Notifications,
  Tooltip,
} from "@/components";

describe("Componentes reutilizables de Doble X Manager", () => {
  it("renderiza Button con estado loading y deshabilita clics", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Escanear
      </Button>
    );
    const btn = screen.getByRole("button", { name: /Escanear/i });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("permite seleccionar opciones en Dropdown", () => {
    const onChange = vi.fn();
    render(
      <Dropdown
        ariaLabel="Nivel"
        value="all"
        onChange={onChange}
        options={[
          { value: "all", label: "Todos" },
          { value: "error", label: "Error" },
        ]}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Nivel" }));
    fireEvent.click(screen.getByRole("option", { name: "Error" }));
    expect(onChange).toHaveBeenCalledWith("error");
  });

  it("muestra y cierra Modal correctamente con Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Confirmar" onClose={onClose}>
        Contenido de prueba
      </Modal>
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renderiza Card, Input (con clearLabel por defecto), Badge, Tooltip, EmptyState, LoadingState y Notifications", () => {
    const onClear = vi.fn();
    const onDismiss = vi.fn();
    render(
      <div>
        <Card>
          <CardHeader title="Tarjeta" subtitle="Subtítulo" />
          <CardBody>
            <Input value="abc" onChange={() => {}} clearable onClear={onClear} label="Campo" />
            <Badge variant="accent" dot>
              Activo
            </Badge>
            <Tooltip content="Ayuda rápida">
              <span>Info</span>
            </Tooltip>
            <EmptyState
              icon={<span>IC</span>}
              title="Vacío"
              description="Sin elementos"
            />
            <LoadingState label="Cargando..." />
          </CardBody>
        </Card>
        <Notifications
          items={[{ id: "1", type: "info", title: "Aviso", createdAt: Date.now(), message: "Detalle" }]}
          onDismiss={onDismiss}
        />
      </div>
    );

    expect(screen.getByText("Tarjeta")).toBeInTheDocument();
    expect(screen.getByText("Activo")).toBeInTheDocument();
    expect(screen.getByText("Vacío")).toBeInTheDocument();
    expect(screen.getByText("Cargando...")).toBeInTheDocument();
    expect(screen.getByText("Aviso")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar campo" }));
    expect(onClear).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Descartar notificación" }));
    expect(onDismiss).toHaveBeenCalledWith("1");
  });
});
