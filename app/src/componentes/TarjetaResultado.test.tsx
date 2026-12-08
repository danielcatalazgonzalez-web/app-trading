import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Explicacion } from "../explicacion";
import type { VistaResultado } from "../resultado";
import { TarjetaResultado } from "./TarjetaResultado";

const vista: VistaResultado = { lado: "compra", toca: "stop", minutos: 30, r: -1, importe: null, spread: null, operado: true, titular: "Tocó el stop", frase: null };
const explicacion = (tfSenal: Explicacion["tfSenal"], tfContexto: Explicacion["tfContexto"]): Explicacion =>
  ({ porQue: "La señal.", contexto: "El contexto.", indicadores: "RSI 14: 50.", dificultad: "Media.", tfSenal, tfContexto });

describe("tarjeta del resultado", () => {
  it("los títulos dicen de qué gráfico son la señal y el contexto (prueba en el navegador del 2026-12-07, punto 14)", () => {
    render(<TarjetaResultado vista={vista} explicacion={explicacion("M5", "H1")} />);
    expect(screen.getByText("La señal, en el gráfico de 5 minutos (M5)")).toBeInTheDocument();
    expect(screen.getByText("El contexto, en el gráfico de 1 hora (H1)")).toBeInTheDocument();
    expect(screen.getByText("Indicadores")).toBeInTheDocument();
    expect(screen.queryByText("Por qué salió")).toBeNull();
  });
  it("en swing: señal en H1 y contexto en el diario", () => {
    render(<TarjetaResultado vista={vista} explicacion={explicacion("H1", "D1")} />);
    expect(screen.getByText("La señal, en el gráfico de 1 hora (H1)")).toBeInTheDocument();
    expect(screen.getByText("El contexto, en el gráfico diario (D1)")).toBeInTheDocument();
  });
});
