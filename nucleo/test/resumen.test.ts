import { describe, expect, it } from "vitest";
import { construirResumen, contarSetups } from "../src/resumen";
import type { EntradaCatalogo } from "../src/tipos";

const entrada = (estrategia: string, dificultad: string, tendencia: string, sesion = "londres"): EntradaCatalogo => ({
  id: "x", estrategia, direccion: "compra",
  etiquetas: { tendencia, volatilidad: "normal", sesion, dificultad, puntos_dificultad: 0, indicadores: [] },
} as unknown as EntradaCatalogo);

const activos = [
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" },
  { id: "btcusd", nombre: "Bitcoin", familia: "cripto", unidad: "$" },
];
const resumen = construirResumen([
  { activo: "xauusd", estilo: "intradia", setups: [entrada("rebote_rsi", "facil", "alcista"), entrada("rebote_rsi", "facil", "alcista"), entrada("cruce_macd", "media", "rango")] },
  { activo: "btcusd", estilo: "swing", setups: [entrada("bollinger", "dificil", "bajista", "asia")] },
], activos);

describe("resumen del catálogo", () => {
  it("agrupa los setups iguales y cuenta el total", () => {
    expect(resumen.total).toBe(4);
    expect(resumen.combinaciones).toHaveLength(3);
    expect(resumen.activos).toEqual(activos);
  });

  it.each([
    [{}, 4],
    [{ activos: ["xauusd"] }, 3],
    [{ estilos: ["swing"] }, 1],
    [{ estrategias: ["rebote_rsi", "bollinger"] }, 3],
    [{ dificultades: ["facil"], tendencias: ["rango"] }, 0],
    [{ sesiones: ["asia"] }, 1],
    [{ activos: [] }, 4],
  ])("con los filtros %j cuenta %i", (filtros, n) => {
    expect(contarSetups(resumen, filtros)).toBe(n);
  });

  it("sin los setups de la reserva del reto diario y del torneo semanal: el contador decía 118.800 y en Entrenar hay 113.960 (auditoría del 2026-11-04, §3.4.4)", () => {
    const con = (id: string, estrategia: string) => ({ ...entrada(estrategia, "facil", "alcista"), id });
    const r = construirResumen([{ activo: "xauusd", estilo: "intradia", setups: [con("a", "rebote_rsi"), con("b", "rebote_rsi"), con("c", "cruce_macd")] }],
      activos, new Set(["b", "c"]));
    expect(r.total).toBe(1);
    expect(r.combinaciones).toHaveLength(1);
    expect(contarSetups(r, {})).toBe(1);
  });

  it("un valor desconocido en el catálogo es un error (el formato cambió)", () => {
    expect(() => construirResumen([{ activo: "xauusd", estilo: "intradia", setups: [entrada("inventada", "facil", "alcista")] }], activos))
      .toThrow("inventada");
  });
});
