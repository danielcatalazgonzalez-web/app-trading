import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/Grafico", () => ({ Grafico: (p: { colores: { sube: string } }) => <div data-testid="vista-previa">{p.colores.sube}</div> }));

const guardadas = () => JSON.parse(localStorage.getItem("preferencias")!);

describe("ajustes", () => {
  it("tema de la app: oscuro a mano", async () => {
    renderizar("/ajustes");
    await userEvent.click(await screen.findByRole("radio", { name: "Oscuro" }));
    expect(document.documentElement).toHaveClass("oscuro");
    expect(guardadas().modo).toBe("oscuro");
  });

  it("colores de los gráficos: un tema, a mano, y volver al tema; la vista previa cambia en directo", async () => {
    renderizar("/ajustes");
    await userEvent.click(await screen.findByRole("radio", { name: /Daltónicos/ }));
    expect(guardadas().temaGrafico).toBe("daltonicos");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#1f6fd1");
    fireEvent.input(screen.getByLabelText("Velas que suben"), { target: { value: "#000000" } });
    expect(guardadas().aMano).toEqual({ sube: "#000000" });
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("#000000");
    await userEvent.click(screen.getByRole("button", { name: "Volver al tema" }));
    expect(guardadas().aMano).toEqual({});
  });

  it("gráficos por defecto y zona horaria", async () => {
    renderizar("/ajustes");
    await userEvent.selectOptions(await screen.findByLabelText("Swing, gráfico 1"), "M30");
    expect(guardadas().graficos.swing).toEqual(["M30", "H4", "D1"]);
    await userEvent.selectOptions(screen.getByLabelText("Zona horaria"), "Asia/Kolkata");
    expect(guardadas().zonaHoraria).toBe("Asia/Kolkata");
  });
});
