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
    // «Sistema» y no «Como el sistema»: en el móvil, la tercera opción se partía en dos líneas (recorrido del brief de calidad)
    expect(screen.getByRole("radio", { name: "Sistema" })).toBeInTheDocument();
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
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#7ae3d6");   // oscuro por defecto: el verde del modo oscuro
    fireEvent.input(screen.getByLabelText("Velas que suben"), { target: { value: "#000000" } });
    expect(guardadas().aMano).toEqual({ sube: "#000000" });
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#000000");
    await userEvent.click(screen.getByRole("button", { name: "Restablecer" }));
    expect(guardadas().aMano).toEqual({});
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#7ae3d6");
  });

  it("colores para daltónicos: apagado por defecto; al activarlo se guarda, marca la raíz y cambia las velas", async () => {
    renderizar("/ajustes");
    const interruptor = await screen.findByRole("switch", { name: "Colores para daltónicos" });
    expect(interruptor).not.toBeChecked();
    expect(interruptor).toHaveAccessibleDescription("Azul y naranja en lugar de verde y rojo, en el gráfico y en toda la app.");
    await userEvent.click(interruptor);
    expect(interruptor).toBeChecked();
    expect(guardadas().daltonico).toBe(true);
    expect(document.documentElement).toHaveClass("daltonico");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#69c1fc");
    await userEvent.click(interruptor);
    expect(document.documentElement).not.toHaveClass("daltonico");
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
