import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ESTRATEGIAS, TF_ENTRADA, estrategiasPorIndicadores } from "../src/estrategias";

const referencias = JSON.parse(readFileSync(new URL("./referencias/indicadores.json", import.meta.url), "utf8")) as {
  estrategias: { id: string; nombre: string; ratio: number; indicadores: string[]; rebote: boolean }[];
};

describe("estrategias", () => {
  it("coinciden con las de la fábrica (id, nombre, ratio, indicadores y rebote)", () => {
    const nucleo = Object.values(ESTRATEGIAS).map(({ id, nombre, ratio, indicadores, rebote }) => ({ id, nombre, ratio, indicadores, rebote }));
    expect(nucleo).toEqual(referencias.estrategias);
  });

  it("cada estrategia con indicadores los carga en el gráfico, y todas tienen su frase para los dos lados", () => {
    for (const e of Object.values(ESTRATEGIAS)) {
      if (e.indicadores.length > 0) expect(e.grafico.length, e.id).toBeGreaterThan(0);
      expect(e.porQue.compra.length, e.id).toBeGreaterThan(20);
      expect(e.porQue.venta.length, e.id).toBeGreaterThan(20);
    }
  });

  it.each([
    [["RSI", "MACD"], ["rebote_rsi", "cruce_macd"]],
    [["EMA"], ["cruce_medias", "retroceso_tendencia"]],
    [["solo_precio"], ["ruptura_rango"]],
    [["Bollinger", "solo_precio"], ["bollinger", "ruptura_rango"]],
    [[], []],
  ] as const)("los indicadores %j dan las estrategias %j", (elegidos, esperadas) => {
    expect(estrategiasPorIndicadores(elegidos)).toEqual(esperadas);
  });

  it("temporalidad de entrada por estilo", () => {
    expect(TF_ENTRADA).toEqual({ intradia: "M5", swing: "H1" });
  });
});
