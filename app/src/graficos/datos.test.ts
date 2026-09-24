import type { SetupAntes, Vela } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { lineasPrecio, seriesIndicador, unirVelas, velaDelToque, velasDe, velasGrafico } from "./datos";
import { momentoSetup } from "./tiempo";

const vela = (s: number, c: number, v = 0): Vela => [s, c, c + 1, c - 1, c, v];
const antes = (direccion?: "compra" | "venta") =>
  ({ id: "x", direccion, stop: 2, objetivo: 3, dia_semana: 0, hora_utc: "10:00", velas: { M5: [vela(-600, 1), vela(-300, 2)] } }) as unknown as SetupAntes;

describe("datos de los gráficos", () => {
  it("una temporalidad que falta da una lista vacía (la pestaña lo dice, no se rompe)", () => {
    expect(velasDe(antes(), "D1")).toEqual([]);
    expect(velasDe(antes(), "M5")).toHaveLength(2);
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

  it("la marca del resultado cae en la vela que contiene ese minuto", () => {
    const m1 = [vela(0, 1), vela(60, 1), vela(120, 1), vela(180, 1), vela(240, 1)];
    expect(velaDelToque(m1, "M1", 5)).toBe(240);
    const m5 = [vela(0, 1), vela(300, 1)];
    expect(velaDelToque(m5, "M5", 7)).toBe(300);
    expect(velaDelToque(m5, "M5", 30)).toBeNull();
  });
});
