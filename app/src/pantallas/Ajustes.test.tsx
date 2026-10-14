import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/Grafico", () => ({ Grafico: (p: { colores: { sube: string } }) => <div data-testid="vista-previa">{p.colores.sube}</div> }));

const guardadas = () => JSON.parse(localStorage.getItem("preferencias")!);

describe("ajustes", () => {
  it("tema de la app: oscuro por defecto; claro a mano", async () => {
    renderizar("/ajustes");
    expect(await screen.findByRole("radio", { name: "Oscuro" })).toBeChecked();
    expect(document.documentElement).toHaveClass("oscuro");
    await userEvent.click(screen.getByRole("radio", { name: "Claro" }));
    expect(document.documentElement).toHaveClass("claro");
    expect(document.documentElement).not.toHaveClass("oscuro");
    expect(guardadas().modo).toBe("claro");
  });

  it("colores de los gráficos: solo a mano, con «Restablecer»; la vista previa cambia en directo", async () => {
    renderizar("/ajustes");
    expect(await screen.findByRole("heading", { name: "Colores de los gráficos" })).toBeInTheDocument();   // un nombre, como las demás secciones
    expect(screen.queryByRole("radio", { name: /Papel y oro|TradingView|Monocromo|Daltónicos/ })).not.toBeInTheDocument();
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#6fb393");   // oscuro por defecto: el verde del modo oscuro
    fireEvent.input(screen.getByLabelText("Velas que suben"), { target: { value: "#000000" } });
    expect(guardadas().aMano).toEqual({ sube: "#000000" });
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#000000");
    await userEvent.click(screen.getByRole("button", { name: "Restablecer" }));
    expect(guardadas().aMano).toEqual({});
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#6fb393");
  });

  it("cuadrícula: quitada por defecto y sin su color; al activarla se guarda y aparece su color", async () => {
    renderizar("/ajustes");
    const interruptor = await screen.findByRole("switch", { name: "Mostrar cuadrícula" });
    expect(interruptor).not.toBeChecked();
    expect(screen.queryByLabelText("Cuadrícula")).not.toBeInTheDocument();
    await userEvent.click(interruptor);
    expect(interruptor).toBeChecked();
    expect(guardadas().cuadricula).toBe(true);
    expect(screen.getByLabelText("Cuadrícula")).toBeInTheDocument();
  });

  it("animación del resultado: «Según el móvil» por defecto, o «Siempre»", async () => {
    renderizar("/ajustes");
    expect(await screen.findByRole("radio", { name: "Según el móvil" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Siempre" }));
    expect(guardadas().animacion).toBe("siempre");
  });

  it("gráficos por defecto y zona horaria", async () => {
    renderizar("/ajustes");
    await userEvent.selectOptions(await screen.findByLabelText("Swing, gráfico 1"), "M30");
    expect(guardadas().graficos.swing).toEqual(["M30", "H4", "D1"]);
    await userEvent.selectOptions(screen.getByLabelText("Zona horaria"), "Asia/Kolkata");
    expect(guardadas().zonaHoraria).toBe("Asia/Kolkata");
  });
});
