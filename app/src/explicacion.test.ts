import type { SetupAntes } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { explicar } from "./explicacion";

/** Precio que acelera al alza: RSI por encima de 70 e histograma del MACD positivo en la última vela. */
const velas = Array.from({ length: 80 }, (_, i) => { const c = (i * i) / 10; return [i * 300 - 80 * 300, c, c + 1, c - 1, c, 0]; });
const antes = (estrategia: string, tendencia: string, dificultad: string, puntos: number, volatilidad = "alta", estilo = "intradia") => ({
  estrategia, estilo,
  etiquetas: { tendencia, volatilidad, sesion: "nueva_york", dificultad, puntos_dificultad: puntos, indicadores: [] },
  velas: { M5: velas, H1: velas },
}) as unknown as SetupAntes;

describe("explicación del setup", () => {
  it("por qué salió, contexto e indicadores", () => {
    const e = explicar(antes("cruce_medias", "alcista", "dificil", 2), "compra");
    expect(e.porQue).toBe("La EMA 9 cruzó por encima de la 21 con el precio por encima de la EMA 50.");
    expect(e.contexto).toBe("Tendencia alcista, volatilidad alta, sesión de Nueva York.");
    expect(e.indicadores).toMatch(/^RSI 14: (7\d|8\d|9\d|100)\. MACD a favor\.$/);
  });
  it("dice en qué temporalidad están la señal y el contexto (prueba en el navegador del 2026-12-07, punto 14)", () => {
    const intradia = explicar(antes("cruce_medias", "alcista", "dificil", 2), "compra");
    expect([intradia.tfSenal, intradia.tfContexto]).toEqual(["M5", "H1"]);
    const swing = explicar(antes("cruce_medias", "alcista", "dificil", 2, "alta", "swing"), "compra");
    expect([swing.tfSenal, swing.tfContexto]).toEqual(["H1", "D1"]);
  });
  it("deduce los motivos de la dificultad con las reglas de la fábrica", () => {
    expect(explicar(antes("cruce_medias", "alcista", "dificil", 2), "compra").dificultad)
      .toBe("Difícil: RSI o MACD iban en contra y la volatilidad era muy alta.");
    expect(explicar(antes("rebote_rsi", "rango", "media", 1), "compra").dificultad).toBe("Media: el contexto iba en contra.");
    expect(explicar(antes("rebote_rsi", "alcista", "facil", 0), "compra").dificultad).toBe("Fácil: todo acompañaba.");
  });
  it("con volatilidad baja, la extrema es «muy baja»: no dice «baja» y «extrema» a la vez (auditoría del 2026-11-04, §6.4.1)", () => {
    const e = explicar(antes("cruce_medias", "alcista", "dificil", 2, "baja"), "compra");
    expect(e.contexto).toBe("Tendencia alcista, volatilidad baja, sesión de Nueva York.");
    expect(e.dificultad).toBe("Difícil: RSI o MACD iban en contra y la volatilidad era muy baja.");
  });
  it("si las cuentas no cuadran, solo dice el nivel", () => {
    expect(explicar(antes("rebote_rsi", "alcista", "dificil", 3), "compra").dificultad).toBe("Difícil.");
  });
});
