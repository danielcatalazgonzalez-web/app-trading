import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atr, bollinger, cci, dmi, donchian, ema, estocastico, keltner, macd, nivelesDia, parabolicSar, rma, rsi, sma, stochRsi, supertrend, wma, type Serie } from "../src/indicadores";
import type { Vela } from "../src/tipos";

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

interface CasoNuevo { setup: string; activo: string; tf: string; series: Record<string, Serie> }
const nuevas = JSON.parse(readFileSync(new URL("./referencias/indicadores-nuevos.json", import.meta.url), "utf8")) as { casos: CasoNuevo[] };

describe("igual que la referencia, indicadores nuevos", () => {
  it("hay 9 casos, los mismos que los de la fábrica", () => {
    expect(nuevas.casos.map((c) => c.setup + c.tf)).toEqual(referencias.casos.map((c) => c.setup + c.tf));
  });
  nuevas.casos.forEach((caso, n) => {
    it(`${caso.activo} ${caso.tf} (${caso.setup})`, () => {
      const velas = referencias.casos[n].velas;
      const h = velas.map((v) => v[1]);
      const l = velas.map((v) => v[2]);
      const c = velas.map((v) => v[3]);
      const kc = keltner(h, l, c);
      const dc = donchian(h, l);
      const st = supertrend(h, l, c);
      const dm = dmi(h, l, c);
      const rapido = estocastico(h, l, c);
      const lento = estocastico(h, l, c, 14, 3, 3);
      const sr = stochRsi(c);
      const calculadas: Record<string, Serie> = {
        wma20: wma(c, 20), kc_media: kc.media, kc_sup: kc.sup, kc_inf: kc.inf, dc_sup: dc.sup, dc_inf: dc.inf, dc_media: dc.media,
        sar: parabolicSar(h, l, c), st_linea: st.linea, st_alcista: st.alcista.map((a) => (a === null ? null : a ? 1 : 0)),
        dmi_mas: dm.mas, dmi_menos: dm.menos, adx: dm.adx, est_k: rapido.k, est_d: rapido.d, est_lento_k: lento.k, est_lento_d: lento.d,
        srsi_k: sr.k, srsi_d: sr.d, cci20: cci(h, l, c),
      };
      for (const [nombre, esperada] of Object.entries(caso.series)) comparar(calculadas[nombre], esperada, nombre);
    });
  });
});

/** Velas con máximo y mínimo a medio punto del cierre. */
const conCierres = (cierres: number[]) => ({ h: cierres.map((x) => x + 0.5), l: cierres.map((x) => x - 0.5), c: cierres });
const sinValor = (s: Serie) => s.every((v) => v === null);

describe("casos a mano, indicadores nuevos", () => {
  it("wma: pesos 1…n", () => {
    expect(wma([1, 2, 3, 4], 3)).toEqual([null, null, 14 / 6, 20 / 6]);
  });
  it("donchian: incluye la vela actual", () => {
    expect(donchian([3, 5, 4], [1, 2, 0], 2)).toEqual({ sup: [null, 5, 5], inf: [null, 1, 0], media: [null, 3, 2.5] });
  });
  it("estocástico, Stoch RSI y CCI: un tramo plano no da valor", () => {
    const plano = Array.from({ length: 30 }, () => 5);
    expect(sinValor(estocastico(plano, plano, plano).k)).toBe(true);
    expect(sinValor(estocastico(plano, plano, plano).d)).toBe(true);
    expect(sinValor(stochRsi(plano).k)).toBe(true);
    expect(sinValor(cci(plano, plano, plano))).toBe(true);
    // tras 20 planas, 30 en zigzag (dos arriba, una abajo): las últimas ya tienen valor
    const cierres = [...Array.from({ length: 20 }, () => 5), ...Array.from({ length: 30 }, (_, i) => 5 + Math.floor(i / 2) + (i % 2) * 2)];
    const { h, l, c } = conCierres(cierres);
    for (const s of [estocastico(h, l, c).k, stochRsi(c).k, stochRsi(c).d, cci(h, l, c)]) {
      expect(s.at(-1)).not.toBeNull();
      expect(s.every((v) => v === null || Number.isFinite(v))).toBe(true);
    }
  });
  it("CCI y Stoch RSI: un tramo plano con precios que no son exactos en coma flotante tampoco da valor", () => {
    for (const precio of [0.1, 0.7, -1.23, 0.00037, -0.3]) {
      const plano = Array.from({ length: 30 }, () => precio);
      expect(sinValor(cci(plano, plano, plano)), `cci ${precio}`).toBe(true);
    }
    // tras moverse, un tramo plano: el RSI queda constante (con ruido de coma flotante) y el Stoch RSI no debe saltar
    const cierres = [...Array.from({ length: 40 }, (_, i) => 1.1 + Math.sin(i) * 0.01), ...Array.from({ length: 40 }, () => 1.1)];
    const s = stochRsi(cierres);
    expect(s.k.slice(-10).every((v) => v === null)).toBe(true);
    expect(s.d.slice(-10).every((v) => v === null)).toBe(true);
  });
  it("supertrend: con precios negativos arranca en sus bandas", () => {
    const { h, l, c } = conCierres(Array.from({ length: 40 }, (_, i) => -50 + i));
    const st = supertrend(h, l, c);
    const rango = atr(h, l, c, 10);
    const primera = st.linea.findIndex((v) => v !== null);
    expect(primera).toBe(9);
    expect(st.linea[9]).toBeCloseTo((h[9] + l[9]) / 2 + 3 * (rango[9] as number), 10);
    const movido = supertrend(h.map((x) => x + 1000), l.map((x) => x + 1000), c.map((x) => x + 1000));
    st.linea.forEach((v, i) => (v === null ? expect(movido.linea[i]).toBeNull() : expect(movido.linea[i]).toBeCloseTo(v + 1000, 8)));
    expect(movido.alcista).toEqual(st.alcista);
  });
  it("sar y supertrend cambian de lado", () => {
    const { h, l, c } = conCierres([...Array.from({ length: 30 }, (_, i) => i), ...Array.from({ length: 30 }, (_, i) => 28 - i)]);
    const st = supertrend(h, l, c);
    expect(st.alcista.slice(20, 30)).toContain(true);
    expect(st.alcista.at(-1)).toBe(false);
    const sar = parabolicSar(h, l, c);
    expect(sar[25] as number).toBeLessThan(l[25]);
    expect(sar.at(-1) as number).toBeGreaterThan(h.at(-1) as number);
  });
  it("nivelesDia: los del día anterior, y sin valor fuera de los días conocidos", () => {
    const d1: Vela[] = [[-172_800, 5, 10, 2, 6, 0], [-86_400, 6, 12, 4, 11, 0], [0, 11, 13, 10, 12, 0]];
    const n = nivelesDia([-90_000, -3_600, 60, 90_000], d1);
    const fila = (i: number) => [n.pp[i], n.r1[i], n.r2[i], n.r3[i], n.s1[i], n.s2[i], n.s3[i], n.maximo[i], n.minimo[i]];
    expect(fila(0)).toEqual(Array(9).fill(null));
    expect(fila(1)).toEqual([6, 10, 14, 22, 2, -2, -10, 10, 2]);
    expect(fila(2)).toEqual([9, 14, 17, 25, 6, 1, -7, 12, 4]);
    expect(fila(3)).toEqual(Array(9).fill(null));
  });
});
