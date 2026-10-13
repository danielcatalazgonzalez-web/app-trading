import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FilterX } from "lucide-react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { simularPantalla } from "../test/preparar";
import { ProveedorAvisos, useAvisar } from "./Avisos";
import { Chip, Etiqueta } from "./Chip";
import { ControlSegmentado } from "./ControlSegmentado";
import { ErrorVista, Vacio } from "./Estados";
import { PanelDesplegable } from "./PanelDesplegable";

describe("ControlSegmentado", () => {
  it("marca la opción elegida y avisa al cambiar", async () => {
    const onCambiar = vi.fn();
    render(<ControlSegmentado etiqueta="Nivel" id="n" valor="1" onCambiar={onCambiar}
      opciones={[{ valor: "1", etiqueta: "¿Entrarías?" }, { valor: "2", etiqueta: "Dirección" }]} />);
    expect(screen.getByRole("radio", { name: "¿Entrarías?" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: "Dirección" }));
    expect(onCambiar).toHaveBeenCalledWith("2");
  });
});

describe("Chip y Etiqueta", () => {
  it("el chip indica si está activo", () => {
    render(<Chip activo onClick={() => {}}>RSI</Chip>);
    expect(screen.getByRole("button", { name: "RSI" })).toHaveAttribute("aria-pressed", "true");
  });
  it("el chip desactivado se ve desactivado (atenuado, sin realce al pasar y con el cursor de prohibido)", () => {
    render(<Chip activo={false} disabled onClick={() => {}}>Oro</Chip>);
    const chip = screen.getByRole("button", { name: "Oro" });
    expect(chip).toBeDisabled();
    expect(chip).toHaveClass("disabled:opacity-40", "disabled:cursor-not-allowed", "disabled:hover:border-linea");
  });
  it("la etiqueta se quita con su botón", async () => {
    const onQuitar = vi.fn();
    render(<Etiqueta onQuitar={onQuitar} textoQuitar="Quitar Oro">Oro</Etiqueta>);
    await userEvent.click(screen.getByRole("button", { name: "Quitar Oro" }));
    expect(onQuitar).toHaveBeenCalled();
  });
});

describe("estados", () => {
  it("vacío con su acción", () => {
    render(<Vacio icono={FilterX} titulo="Filtros muy estrechos" texto="Quita alguno." accion={<button type="button">Cambiar filtros</button>} />);
    expect(screen.getByRole("heading", { name: "Filtros muy estrechos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cambiar filtros" })).toBeInTheDocument();
  });
  it("error con reintentar", async () => {
    const onReintentar = vi.fn();
    render(<ErrorVista mensaje="No hay conexión con el servidor" onReintentar={onReintentar} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No hay conexión con el servidor");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onReintentar).toHaveBeenCalled();
  });
});

describe("avisos", () => {
  it("se muestran y desaparecen solos", async () => {
    vi.useFakeTimers();
    function Disparador() {
      const avisar = useAvisar();
      return <button type="button" onClick={() => avisar("Setup 4: +1,50 R", "exito")}>avisar</button>;
    }
    render(<ProveedorAvisos duracion={1000}><Disparador /></ProveedorAvisos>);
    act(() => screen.getByRole("button", { name: "avisar" }).click());
    expect(screen.getByText("Setup 4: +1,50 R")).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(1500); });
    vi.useRealTimers();
    await vi.waitFor(() => expect(screen.queryByText("Setup 4: +1,50 R")).not.toBeInTheDocument());
  });

  it("como mucho uno a la vez: el nuevo sustituye al anterior (no se apilan encima del gráfico)", async () => {
    function Disparador() {
      const avisar = useAvisar();
      return (
        <>
          <button type="button" onClick={() => avisar("Setup 3: +146 € (+1,46 R)", "exito")}>tres</button>
          <button type="button" onClick={() => avisar("Setup 4: −109 € (−1,09 R)")}>cuatro</button>
        </>
      );
    }
    render(<ProveedorAvisos><Disparador /></ProveedorAvisos>);
    act(() => screen.getByRole("button", { name: "tres" }).click());
    act(() => screen.getByRole("button", { name: "cuatro" }).click());
    expect(screen.getByText("Setup 4: −109 € (−1,09 R)")).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByText("Setup 3: +146 € (+1,46 R)")).not.toBeInTheDocument());
  });
});

describe("panel desplegable", () => {
  function Panel() {
    const [abierto, setAbierto] = useState(false);
    return (
      <PanelDesplegable titulo="Activos" abierto={abierto} onCambiar={setAbierto} disparador={<button type="button">Abrir</button>}>
        <p>Contenido del panel</p>
      </PanelDesplegable>
    );
  }
  it("en el ordenador cae bajo la fila", async () => {
    render(<Panel />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(await screen.findByText("Contenido del panel")).toBeInTheDocument();
  });
  it("en el móvil sube como hoja (diálogo)", async () => {
    simularPantalla({ movil: true });
    render(<Panel />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(await screen.findByRole("dialog", { name: "Activos" })).toHaveTextContent("Contenido del panel");
  });
});
