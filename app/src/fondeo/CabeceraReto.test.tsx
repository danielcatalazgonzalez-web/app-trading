import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { retoDePrueba } from "../test/reto";
import { CabeceraReto } from "./CabeceraReto";

// La barra va del límite total (9000 $) al objetivo (11.000 $): cada 1 % de la barra son 20 $.
const reto = retoDePrueba({ saldo: 1_000_000, saldoInicioDia: 1_000_000 });
const tramo = (cual: string) => document.querySelector<HTMLElement>(`[data-tramo="${cual}"]`);

describe("la cabecera del reto", () => {
  it("mientras se elige el riesgo: el relleno acaba donde dejaría el stop, con un tramo rojo hasta el saldo y uno verde hasta el objetivo", () => {
    render(<CabeceraReto reto={reto} previsto={{ stop: 10_000, objetivo: 20_000 }} />);
    expect(tramo("saldo")).toHaveStyle({ width: "45%" });                 // 9900 $
    expect(tramo("stop")).toHaveStyle({ left: "45%", width: "5%" });      // de 9900 $ a 10.000 $
    expect(tramo("objetivo")).toHaveStyle({ left: "50%", width: "10%" }); // de 10.000 $ a 10.200 $
    expect(screen.getByRole("img")).toHaveAccessibleName(/; si toca el stop, 9900\s\$; si toca el objetivo, 10\.200\s\$$/);
  });

  it("sin riesgo que enseñar (tras decidir), solo el saldo", () => {
    render(<CabeceraReto reto={reto} />);
    expect(tramo("saldo")).toHaveStyle({ width: "50%" });
    expect(tramo("stop")).toBeNull();
    expect(tramo("objetivo")).toBeNull();
  });

  it("los tramos no se salen de la barra", () => {
    render(<CabeceraReto reto={reto} previsto={{ stop: 150_000, objetivo: 300_000 }} />);
    expect(tramo("saldo")).toHaveStyle({ width: "0%" });
    expect(tramo("stop")).toHaveStyle({ left: "0%", width: "50%" });
    expect(tramo("objetivo")).toHaveStyle({ left: "50%", width: "50%" });
  });
});
