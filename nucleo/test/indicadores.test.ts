import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atr, bollinger, ema, macd, rma, rsi, sma, type Serie } from "../src/indicadores";

interface Caso { setup: string; activo: string; tf: string; velas: number[][]; series: Record<string, Serie> }
const referencias = JSON.parse(readFileSync(new URL("./referencias/indicadores.json", import.meta.url), "utf8")) as { casos: Caso[] };

/** Igual salvo por redondeos de coma flotante (pandas suma de otra manera). */
function comparar(calculada: Serie, esperada: Serie, nombre: string) {
  const ultimas = calculada.slice(-esperada.length);
  expect(ultimas.length, nombre).toBe(esperada.length);
  ultimas.forEach((v, i) => {
    const e = esperada[i];
    if (e === null) return expect(v, `${nombre}[${i}]`).toBeNull();
    expect(v, `${nombre}[${i}]`).not.toBeNull();
    expect(Math.abs((v as number) - e), `${nombre}[${i}]`).toBeLessThanOrEqual(1e-8 * Math.max(1, Math.abs(e)));
  });
}

describe("casos a mano", () => {
  it("sma: media de las n últimas", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
  it("ema: arranca con la media simple", () => {
    expect(ema([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
  it("rma: media de Wilder (alfa = 1/n)", () => {
    expect(rma([2, 4, 6, 8], 2)).toEqual([null, 3, 4.5, 6.25]);
  });
  it("ema: salta los valores que faltan al principio", () => {
    const r = ema([null, 1, 2, 3], 2);
    expect(r[0]).toBeNull();
    expect(r[1]).toBeNull();
    expect(r[2]).toBe(1.5);
    expect(r[3]).toBeCloseTo(2.5, 12);
  });
  it("un hueco en mitad de la serie es un error", () => {
    expect(() => ema([1, 2, null, 4, 5], 2)).toThrow("huecos");
  });
  it("con menos valores que el periodo, todo vacío", () => {
    expect(ema([1, 2], 3)).toEqual([null, null]);
  });
  it("rsi sin bajadas vale 100", () => {
    expect(rsi([1, 2, 3, 4, 5, 6], 3).slice(3)).toEqual([100, 100, 100]);
  });
  it("bollinger con precio plano: bandas pegadas a la media", () => {
    expect(bollinger([1, 1, 1], 3)).toEqual({ media: [null, null, 1], sup: [null, null, 1], inf: [null, null, 1] });
  });
  it("atr: la primera vela usa solo máximo menos mínimo", () => {
    expect(atr([3, 5], [1, 2], [2, 4], 1)).toEqual([2, 3]);
  });
  it("macd: línea, señal e histograma", () => {
    const cierres = Array.from({ length: 60 }, (_, i) => Math.sin(i / 5) * 10);
    const m = macd(cierres);
    expect(m.macd[24]).toBeNull();
    expect(m.macd[25]).not.toBeNull();
    expect(m.senal[32]).toBeNull();
    expect(m.senal[33]).not.toBeNull();
    expect(m.hist[40]).toBeCloseTo((m.macd[40] as number) - (m.senal[40] as number), 12);
  });
});

describe("igual que la fábrica con setups reales", () => {
  it("hay 9 casos de referencia", () => {
    expect(referencias.casos).toHaveLength(9);
  });
  for (const caso of referencias.casos) {
    it(`${caso.activo} ${caso.tf} (${caso.setup})`, () => {
      const cierres = caso.velas.map((v) => v[3]);
      const altos = caso.velas.map((v) => v[1]);
      const bajos = caso.velas.map((v) => v[2]);
      const m = macd(cierres);
      const b = bollinger(cierres);
      const calculadas: Record<string, Serie> = {
        sma20: sma(cierres, 20), ema9: ema(cierres, 9), ema21: ema(cierres, 21), ema50: ema(cierres, 50),
        ema200: ema(cierres, 200), rsi14: rsi(cierres, 14), macd: m.macd, macd_senal: m.senal, macd_hist: m.hist,
        bb_media: b.media, bb_sup: b.sup, bb_inf: b.inf, atr14: atr(altos, bajos, cierres, 14),
      };
      for (const [nombre, esperada] of Object.entries(caso.series)) comparar(calculadas[nombre], esperada, nombre);
    });
  }
});
