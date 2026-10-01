import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { planCarga, sentenciasInsercion } from "../scripts/plan-carga";
import { fila, idPrueba } from "./ayudas";

describe("planCarga", () => {
  const salida = [{ id: "a", lote: "1" }, { id: "b", lote: "2" }];
  it("sin apunte, completa", () => expect(planCarga(null, salida, false)).toEqual({ tipo: "completa", activos: ["a", "b"] }));
  it("solo activos nuevos, añadir", () => expect(planCarga({ a: "1" }, salida, false)).toEqual({ tipo: "anadir", activos: ["b"] }));
  it("lote cambiado, completa", () => expect(planCarga({ a: "9" }, salida, false)).toEqual({ tipo: "completa", activos: ["a", "b"] }));
  it("activo que ya no está, completa", () => expect(planCarga({ a: "1", b: "2", c: "3" }, salida, false).tipo).toBe("completa"));
  it("todo igual, nada", () => expect(planCarga({ a: "1", b: "2" }, salida, false)).toEqual({ tipo: "nada" }));
  it("--completa manda", () => expect(planCarga({ a: "1", b: "2" }, salida, true)).toEqual({ tipo: "completa", activos: ["a", "b"] }));
});

describe("sentenciasInsercion", () => {
  it("escapa las comillas y repetirla no duplica filas", async () => {
    const filas = [fila(900_001, { estrategia: "o'brien" }), ...Array.from({ length: 900 }, (_, i) => fila(900_002 + i))];
    const sentencias = sentenciasInsercion(filas);
    expect(sentencias).toHaveLength(3);
    for (let vez = 0; vez < 2; vez++) for (const s of sentencias) await env.DB.prepare(s).run();
    const ids = filas.map((f) => f.id);
    const cuenta = await env.DB.prepare(`SELECT COUNT(*) AS n FROM setups WHERE id >= ? AND id <= ?`)
      .bind(ids.reduce((a, b) => (a < b ? a : b)), ids.reduce((a, b) => (a > b ? a : b))).first<{ n: number }>();
    expect(cuenta?.n).toBe(901);
    const guardada = await env.DB.prepare("SELECT estrategia, indicadores, reserva, azar FROM setups WHERE id = ?")
      .bind(idPrueba(900_001)).first();
    expect(guardada).toEqual({ estrategia: "o'brien", indicadores: '["RSI"]', reserva: 0, azar: filas[0].azar });
  });
});
