import type { IndicadorGrafico, SetupAntes, Vela } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import {
  agruparIndicadores, claveIndicador, decimalesIndicador, esDePanel, lineasPrecio, nombreIndicador, rangoVisible, recortarAlToque, seriesIndicador,
  tonosIndicadores, unirVelas, velaDelToque, velasDe, velasGrafico,
} from "./datos";
import { TIPOS_INDICADOR } from "./tipos";
import { momentoSetup } from "./tiempo";

const vela = (s: number, c: number, v = 0): Vela => [s, c, c + 1, c - 1, c, v];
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
    const [e] = seriesIndicador({ tipo: "ema", periodo: 9 }, velas, tiempos);
    expect(e.panel).toBe(false);
    expect(e.datos).toHaveLength(32);
    expect(e.datos[0].time).toBe(tiempos[8]);
    const [r] = seriesIndicador({ tipo: "rsi", periodo: 14 }, velas, tiempos);
    expect(r.panel).toBe(true);
    expect(r.niveles).toEqual([30, 70]);
    expect(seriesIndicador({ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }, velas, tiempos).map((s) => s.tipo)).toEqual(["histograma", "linea", "linea"]);
    expect(seriesIndicador({ tipo: "bollinger", periodo: 20, desviaciones: 2 }, velas, tiempos)).toHaveLength(3);
    expect(seriesIndicador({ tipo: "volumen" }, velas, tiempos)[0].datos).toHaveLength(40);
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
