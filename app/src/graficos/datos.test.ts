import type { IndicadorGrafico, SetupAntes, Vela } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import {
  type ContextoIndicador, agruparIndicadores, claveIndicador, decimalesIndicador, esDePanel, fraccionPanel, lineasPrecio, nombreIndicador, rangoVisible, recortarAlToque, seriesIndicador,
  tonosIndicadores, unirVelas, velaDelToque, velasDe, velasGrafico,
} from "./datos";
import { TIPOS_INDICADOR } from "./tipos";
import { momentoSetup } from "./tiempo";

const vela = (s: number, c: number, v = 0): Vela => [s, c, c + 1, c - 1, c, v];
const ctx: ContextoIndicador = { temporalidad: "M5", d1: [], colores: { sube: "#00aa00", baja: "#aa0000" } };
const antes = (direccion?: "compra" | "venta") =>
  ({ id: "x", direccion, stop: 2, objetivo: 3, dia_semana: 0, hora_utc: "10:00", velas: { M5: [vela(-600, 1), vela(-300, 2)] } }) as unknown as SetupAntes;

describe("datos de los gráficos", () => {
  it("una temporalidad que falta da una lista vacía (la pestaña lo dice, no se rompe)", () => {
    expect(velasDe(antes(), "D1")).toEqual([]);
    expect(velasDe(antes(), "M5")).toHaveLength(2);
  });

  it("al empezar, 90 velas de antes y un hueco de 30 a la derecha de la entrada (un cuarto del ancho)", () => {
    expect(rangoVisible(500, 500)).toEqual({ from: 410, to: 529 });   // la entrada (499) a tres cuartos
    expect(rangoVisible(60, 60)).toEqual({ from: 0, to: 79 });        // con menos velas, el hueco sigue siendo un cuarto
  });

  it("al revelar, el «después» rellena el hueco; si no cabe, el gráfico se abre con un octavo del ancho vacío", () => {
    expect(rangoVisible(500, 510)).toEqual({ from: 410, to: 529 });   // 10 velas después: el gráfico no se mueve
    expect(rangoVisible(500, 515)).toEqual({ from: 410, to: 529 });   // justo caben
    expect(rangoVisible(500, 560)).toEqual({ from: 410, to: 580 });   // no caben: se abre, sin saltos, con 21 de hueco
  });

  it("el «después» sustituye la vela a medio formar y añade las nuevas", () => {
    const unidas = unirVelas([vela(-300, 1), vela(0, 2)], [vela(0, 3), vela(300, 4), vela(-900, 9)]);
    expect(unidas.map((v) => v[0])).toEqual([-300, 0, 300]);
    expect(unidas[1][4]).toBe(3);
  });

  it("los tiempos de las velas se colocan sobre la semana ficticia, en la zona del usuario", () => {
    const m = momentoSetup(0, "10:00");
    const datos = velasGrafico([vela(-300, 1)], m, 60);
    expect(datos[0]).toEqual({ time: m - 300 + 3600, open: 1, high: 2, low: 0, close: 1 });
  });

  it("líneas de precio: nivel 1 en el lado de la dirección; nivel 2 a ambos lados", () => {
    expect(lineasPrecio(antes("compra"), 1).map((l) => [l.tipo, l.precio])).toEqual([["entrada", 0], ["objetivo", 3], ["stop", -2]]);
    expect(lineasPrecio(antes("venta"), 1).map((l) => [l.tipo, l.precio])).toEqual([["entrada", 0], ["objetivo", -3], ["stop", 2]]);
    expect(lineasPrecio(antes(), 2).map((l) => l.precio).sort((a, b) => a - b)).toEqual([-3, -2, 0, 2, 3]);
  });

  it("indicadores: sin huecos, alineados con las velas, y en panel los que van debajo", () => {
    const velas = Array.from({ length: 40 }, (_, i) => vela(i * 300, 100 + Math.sin(i) * 5, i));
    const tiempos = velas.map((v) => v[0] as never);
    const [e] = seriesIndicador({ tipo: "ema", periodo: 9 }, velas, tiempos, ctx);
    expect(e.panel).toBe(false);
    expect(e.datos).toHaveLength(32);
    expect(e.datos[0].time).toBe(tiempos[8]);
    const [r] = seriesIndicador({ tipo: "rsi", periodo: 14 }, velas, tiempos, ctx);
    expect(r.panel).toBe(true);
    expect(r.niveles).toEqual([30, 70]);
    expect(seriesIndicador({ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }, velas, tiempos, ctx).map((s) => s.tipo)).toEqual(["histograma", "linea", "linea"]);
    expect(seriesIndicador({ tipo: "bollinger", periodo: 20, desviaciones: 2 }, velas, tiempos, ctx)).toHaveLength(3);
    expect(seriesIndicador({ tipo: "volumen" }, velas, tiempos, ctx)[0].datos).toHaveLength(40);
  });

  it("las EMAs de la estrategia son un indicador: un chip «EMA 21 · 50 · 200», en el sitio de la primera", () => {
    const conjunto = [{ tipo: "ema", periodo: 21 }, { tipo: "ema", periodo: 50 }, { tipo: "ema", periodo: 200 }] as const;
    const rsi = { tipo: "rsi", periodo: 14 } as const;
    const grupos = agruparIndicadores([rsi, ...conjunto, { tipo: "atr", periodo: 14 }], conjunto);
    expect(grupos.map((g) => g.nombre)).toEqual(["RSI 14", "EMA 21 · 50 · 200", "ATR 14"]);
    expect(grupos[1].indicadores).toEqual(conjunto);
    expect(grupos[0].indicadores).toEqual([rsi]);
    expect(new Set(grupos.map((g) => g.clave)).size).toBe(3);
    // un indicador solo, o un conjunto al que le falta alguno (quitado), van sueltos
    expect(agruparIndicadores([rsi], [rsi]).map((g) => g.nombre)).toEqual(["RSI 14"]);
    expect(agruparIndicadores([conjunto[0], conjunto[2]], conjunto).map((g) => g.nombre)).toEqual(["EMA 21", "EMA 200"]);
  });

  it("cada línea tiene su color en la paleta, sin repetir entre indicadores (Bollinger y MACD dibujan tres; el volumen, ninguna)", () => {
    expect(tonosIndicadores([
      { tipo: "bollinger", periodo: 20, desviaciones: 2 }, { tipo: "volumen" }, { tipo: "ema", periodo: 9 },
      { tipo: "macd", rapida: 12, lenta: 26, senal: 9 },
    ])).toEqual({ "bollinger-20-2": [0, 1, 2], volumen: [], "ema-9": [3], "macd-12-26-9": [4, 5, 6] });
  });

  it("nombres y claves de los nuevos; las de los de antes no cambian", () => {
    const nuevos: IndicadorGrafico[] = [
      { tipo: "wma", periodo: 20 }, { tipo: "keltner", periodo: 20, multiplicador: 2, periodoAtr: 10 }, { tipo: "donchian", periodo: 20 },
      { tipo: "sar", inicio: 0.02, paso: 0.02, maximo: 0.2 }, { tipo: "supertrend", periodoAtr: 10, factor: 3 }, { tipo: "dmi", periodo: 14, suavizado: 14 },
      { tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 }, { tipo: "stoch_rsi", k: 3, d: 3, periodoRsi: 14, periodo: 14 },
      { tipo: "cci", periodo: 20 }, { tipo: "pivotes" }, { tipo: "dia_anterior" },
    ];
    expect(nuevos.map(nombreIndicador)).toEqual([
      "WMA 20", "Keltner 20-2-10", "Donchian 20", "SAR 0,02-0,02-0,2", "Supertrend 10-3", "ADX 14-14", "Estocástico 14-1-3",
      "Stoch RSI 3-3-14-14", "CCI 20", "Pivotes", "Día anterior",
    ]);
    expect(claveIndicador(nuevos[1])).toBe("keltner-20-2-10");
    expect(claveIndicador(nuevos[9])).toBe("pivotes");
    expect([
      claveIndicador({ tipo: "ema", periodo: 20 }), claveIndicador({ tipo: "bollinger", periodo: 20, desviaciones: 2 }),
      claveIndicador({ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }), claveIndicador({ tipo: "volumen" }),
    ]).toEqual(["ema-20", "bollinger-20-2", "macd-12-26-9", "volumen"]);
  });

  it("en panel solo los osciladores, el ADX y el ATR; Keltner dibuja tres líneas, los niveles una y el Supertrend ninguna", () => {
    const enPanel = TIPOS_INDICADOR.filter((t) => esDePanel(t.porDefecto)).map((t) => t.tipo);
    expect(enPanel).toEqual(["dmi", "rsi", "estocastico", "stoch_rsi", "macd", "cci", "atr"]);
    const keltner: IndicadorGrafico = { tipo: "keltner", periodo: 20, multiplicador: 2, periodoAtr: 10 };
    const supertrend: IndicadorGrafico = { tipo: "supertrend", periodoAtr: 10, factor: 3 };
    expect(tonosIndicadores([keltner, { tipo: "pivotes" }, supertrend, { tipo: "ema", periodo: 20 }])).toEqual({
      "keltner-20-2-10": [0, 1, 2], pivotes: [3], "supertrend-10-3": [], "ema-20": [4],
    });
    expect(decimalesIndicador({ tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 }, 2)).toBe(0);
    expect(decimalesIndicador({ tipo: "dmi", periodo: 14, suavizado: 14 }, 2)).toBe(0);
    expect(decimalesIndicador({ tipo: "atr", periodo: 14 }, 2)).toBe(2);
  });

  it("pivotes: siete líneas de un tono, PP más marcada y con su etiqueta", () => {
    const d1: Vela[] = [[-172_800, 5, 10, 2, 6, 0], [-86_400, 6, 12, 4, 11, 0], [0, 11, 13, 10, 12, 0]];
    const velas = [vela(-3_600, 1), vela(-1_800, 2), vela(60, 3)];
    const tiempos = velas.map((v) => v[0] as never);
    const s = seriesIndicador({ tipo: "pivotes" }, velas, tiempos, { ...ctx, d1 });
    expect(s.map((x) => x.clave)).toEqual(["pp", "r1", "r2", "r3", "s1", "s2", "s3"].map((n) => `pivotes-${n}`));
    expect(s.map((x) => x.titulo)).toEqual(["PP", "R1", "R2", "R3", "S1", "S2", "S3"]);
    expect(s.map((x) => x.tono)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(s.map((x) => x.ancho)).toEqual([2, 1, 1, 1, 1, 1, 1]);
    expect(s[0].datos.map((d) => (d as { value: number }).value)).toEqual([6, 6, 9]);
  });

  it("día anterior: máximo y mínimo, con «Máx. día ant.» y «Mín. día ant.»", () => {
    const d1: Vela[] = [[-172_800, 5, 10, 2, 6, 0], [-86_400, 6, 12, 4, 11, 0], [0, 11, 13, 10, 12, 0]];
    const velas = [vela(-3_600, 1), vela(60, 3)];
    const s = seriesIndicador({ tipo: "dia_anterior" }, velas, velas.map((v) => v[0] as never), { ...ctx, d1 });
    expect(s.map((x) => [x.titulo, x.tono, x.datos.map((d) => (d as { value: number }).value)])).toEqual([
      ["Máx. día ant.", 0, [10, 12]], ["Mín. día ant.", 0, [2, 4]],
    ]);
  });

  it("pivotes y día anterior no se dibujan en D1", () => {
    const d1: Vela[] = [[-172_800, 5, 10, 2, 6, 0], [-86_400, 6, 12, 4, 11, 0], [0, 11, 13, 10, 12, 0]];
    const contexto = { ...ctx, d1, temporalidad: "D1" as const };
    expect(seriesIndicador({ tipo: "pivotes" }, d1, d1.map((v) => v[0] as never), contexto)).toEqual([]);
    expect(seriesIndicador({ tipo: "dia_anterior" }, d1, d1.map((v) => v[0] as never), contexto)).toEqual([]);
  });

  it("SAR en puntos; Supertrend con el color de cada lado", () => {
    const velas = Array.from({ length: 40 }, (_, i) => vela(i * 300, i));
    const tiempos = velas.map((v) => v[0] as never);
    const [sar] = seriesIndicador({ tipo: "sar", inicio: 0.02, paso: 0.02, maximo: 0.2 }, velas, tiempos, ctx);
    expect(sar.estilo).toBe("puntos");
    expect(sar.panel).toBe(false);
    // dos tramos, como en TradingView: el alcista (color de las velas que suben) y el bajista, con un hueco donde
    // cambia de lado (si no, una línea cruzaría el precio de una banda a la otra)
    const velasVuelta = [...velas, ...Array.from({ length: 40 }, (_, i) => vela((40 + i) * 300, 39 - i))];
    const tiemposVuelta = velasVuelta.map((v) => v[0] as never);
    const st = seriesIndicador({ tipo: "supertrend", periodoAtr: 10, factor: 3 }, velasVuelta, tiemposVuelta, ctx);
    expect(st.map((x) => [x.clave, x.color])).toEqual([["supertrend-10-3-alcista", "#00aa00"], ["supertrend-10-3-bajista", "#aa0000"]]);
    const conValor = (x: (typeof st)[number]) => x.datos.map((d) => "value" in d);
    expect(conValor(st[0]).at(42)).toBe(true);    // aún alcista (empieza a bajar en la 40)
    expect(conValor(st[1]).at(42)).toBe(false);   // y en la bajista, un hueco
    expect(conValor(st[0]).at(-1)).toBe(false);
    expect(conValor(st[1]).at(-1)).toBe(true);
    expect(st[0].datos).toHaveLength(st[1].datos.length);
  });

  it("estocástico con %K y %D y niveles 20 y 80; ADX/DMI con +DI, −DI y ADX; CCI con −100 y 100", () => {
    const velas = Array.from({ length: 60 }, (_, i) => vela(i * 300, 100 + Math.sin(i / 3) * 5));
    const tiempos = velas.map((v) => v[0] as never);
    const est = seriesIndicador({ tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 }, velas, tiempos, ctx);
    expect(est.map((s) => [s.nombre, s.panel])).toEqual([["Estocástico 14-1-3 (%K)", true], ["Estocástico 14-1-3 (%D)", true]]);
    expect(est[0].niveles).toEqual([20, 80]);
    const adx = seriesIndicador({ tipo: "dmi", periodo: 14, suavizado: 14 }, velas, tiempos, ctx);
    expect(adx.map((s) => s.clave)).toEqual(["dmi-14-14-mas", "dmi-14-14-menos", "dmi-14-14-adx"]);
    expect(adx.map((s) => s.nombre)).toEqual(["ADX 14-14 (+DI)", "ADX 14-14 (−DI)", "ADX 14-14"]);
    expect(seriesIndicador({ tipo: "cci", periodo: 20 }, velas, tiempos, ctx)[0].niveles).toEqual([-100, 100]);
    expect(seriesIndicador({ tipo: "keltner", periodo: 20, multiplicador: 2, periodoAtr: 10 }, velas, tiempos, ctx)).toHaveLength(3);
    expect(seriesIndicador({ tipo: "donchian", periodo: 20 }, velas, tiempos, ctx)).toHaveLength(3);
    expect(seriesIndicador({ tipo: "wma", periodo: 20 }, velas, tiempos, ctx)[0].datos).toHaveLength(41);
    expect(seriesIndicador({ tipo: "stoch_rsi", k: 3, d: 3, periodoRsi: 14, periodo: 14 }, velas, tiempos, ctx)).toHaveLength(2);
  });

  it("fraccionPanel: 27 % con uno; la mitad repartida con tres", () => {
    expect(fraccionPanel(1)).toBe(0.27);
    expect(fraccionPanel(2)).toBe(0.25);
    expect(fraccionPanel(3)).toBeCloseTo(1 / 6, 12);
  });

  it("la marca del resultado cae en la vela que contiene ese minuto", () => {
    const m1 = [vela(0, 1), vela(60, 1), vela(120, 1), vela(180, 1), vela(240, 1)];
    expect(velaDelToque(m1, "M1", 5)).toBe(240);
    const m5 = [vela(0, 1), vela(300, 1)];
    expect(velaDelToque(m5, "M5", 7)).toBe(300);
    expect(velaDelToque(m5, "M5", 30)).toBeNull();
  });

  it("el «después» se corta en la vela del toque (incluida): tras el stop o el objetivo, la operación ya acabó", () => {
    const despues = [vela(-300, 1), vela(0, 2), vela(300, 3), vela(600, 4), vela(900, 5)];
    expect(recortarAlToque(despues, "M5", 12).map((v) => v[0])).toEqual([-300, 0, 300, 600]);   // minuto 12 = segundo 660
    expect(recortarAlToque(despues, "M5", 1).map((v) => v[0])).toEqual([-300, 0]);
    expect(recortarAlToque(despues, "M5", null)).toBe(despues);                                    // se cerró por tiempo: entero
    expect(recortarAlToque(despues, "M5", 500)).toBe(despues);                                     // el toque, más allá de lo que hay
  });
});
