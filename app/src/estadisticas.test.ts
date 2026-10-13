import { describe, expect, it } from "vitest";
import type { ResultadoSetup } from "./api/tipos";
import { estadisticas } from "./estadisticas";
import type { SesionGuardada } from "./sesion/tipos";

const res = (r: number) => ({ direccion: "compra", compra: { r, toca: r > 0 ? "objetivo" : "stop", minutos: 5 }, venta: { r: -r, toca: "stop", minutos: 5 }, velas: {} }) as unknown as ResultadoSetup;

describe("estadísticas de la sesión", () => {
  it("cuenta decisiones, operaciones, R y descartes", () => {
    const s = { nivel: 1, respuestas: {
      a: { decision: "entraria", estado: "enviada", resultado: res(1.5) },
      b: { decision: "entraria", estado: "enviada", resultado: res(-1) },
      c: { decision: "no_entraria", estado: "enviada", resultado: res(1.2) },
      d: { decision: "dudo", estado: "enviada", resultado: res(-1) },
      e: { decision: "entraria", estado: "pendiente" },
      f: { decision: "dudo", estado: "fallida" },
    } } as unknown as SesionGuardada;
    expect(estadisticas(s)).toEqual({ decisiones: 5, operaciones: 2, rTotal: 0.5, rMedia: 0.25, eurosTotal: null, descartadasGanadoras: 1, descartadasPerdedoras: 1, pendientes: 1 });
  });

  it("el total en euros suma lo operado con 1 lote en cada setup; los descartes no cuentan", () => {
    const s = { nivel: 1, respuestas: {
      a: { decision: "entraria", estado: "enviada", resultado: res(1.5), eurosPorR: 100 },
      b: { decision: "entraria", estado: "enviada", resultado: res(-1), eurosPorR: 200 },
      c: { decision: "no_entraria", estado: "enviada", resultado: res(1.2), eurosPorR: 1000 },
    } } as unknown as SesionGuardada;
    expect(estadisticas(s).eurosTotal).toBeCloseTo(-50);   // 1,5 × 100 − 1 × 200
  });

  it("sin euros en alguna operación (una sesión guardada antes), el total se queda en R", () => {
    const s = { nivel: 1, respuestas: {
      a: { decision: "entraria", estado: "enviada", resultado: res(1.5), eurosPorR: 100 },
      b: { decision: "entraria", estado: "enviada", resultado: res(-1) },
    } } as unknown as SesionGuardada;
    expect(estadisticas(s).eurosTotal).toBeNull();
  });
  it("sin operaciones, sin R media", () => {
    expect(estadisticas({ nivel: 2, respuestas: {} } as unknown as SesionGuardada).rMedia).toBeNull();
  });
});
