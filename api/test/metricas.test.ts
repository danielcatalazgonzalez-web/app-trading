import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { tareaProgramada } from "../src/avisos";
import { sentenciasBorrarUsuarios } from "../src/cuenta";
import { cerrarMetricas } from "../src/metricas";
import { contarConsultas, sinTemporadasPorCerrar } from "./ayudas";

const AHORA = Date.parse("2026-11-20T03:00:00Z");   // hoy − 8 = 11-12; hoy − 30 = 10-21

/** Un evento sembrado a mano; `cuando` es el día («2026-11-01») o el instante completo. */
const evento = (usuario: string, tipo: string, cuando: string) => {
  const creado = cuando.length === 10 ? `${cuando}T12:00:00.000Z` : cuando;
  return env.DB.prepare("INSERT INTO eventos (usuario, tipo, dia, creado) VALUES (?, ?, ?, ?)").bind(usuario, tipo, creado.slice(0, 10), creado);
};
const sembrar = (filas: [string, string, string][]) => env.DB.batch(filas.map(([u, t, c]) => evento(u, t, c)));

const filaDe = (fecha: string) => env.DB.prepare("SELECT * FROM metricas_dia WHERE fecha = ?").bind(fecha).first();
const fechasCerradas = async () => (await env.DB.prepare("SELECT fecha FROM metricas_dia ORDER BY fecha").all<{ fecha: string }>()).results.map((f) => f.fecha);
const diasConEventos = async () => (await env.DB.prepare("SELECT DISTINCT dia FROM eventos ORDER BY dia").all<{ dia: string }>()).results.map((f) => f.dia);

beforeEach(async () => {
  await env.DB.batch(["eventos", "metricas_dia"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("cierre diario de las métricas", () => {
  it("cifras de un día", async () => {
    await sembrar([
      ["a", "apertura", "2026-11-01"], ["b", "apertura", "2026-11-01"], ["c", "apertura", "2026-11-01"], ["d", "apertura", "2026-11-01"],
      ["a", "primer_ejercicio", "2026-11-01"], ["a", "registro", "2026-11-03"],
      ["b", "primer_ejercicio", "2026-11-07"],   // dentro: D + 6
      ["c", "primer_ejercicio", "2026-11-08"],   // fuera
      ["a", "visita", "2026-11-02"], ["b", "visita", "2026-11-02"], ["a", "visita", "2026-11-08"],
      ["x", "reto_diario", "2026-11-01"], ["y", "reto_diario", "2026-11-01"],
      ["x", "visita", "2026-11-01"], ["y", "visita", "2026-11-01"], ["z", "visita", "2026-11-01"],
    ]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);
    expect(await filaDe("2026-11-01")).toEqual({
      fecha: "2026-11-01", nuevos: 4, jugaron: 2, se_registraron: 1, registros: 0, retos: 2, activos: 3, vuelven_1: 2, vuelven_7: 1,
    });
  });

  it("el borde de las 00:00 UTC", async () => {
    await sembrar([["a", "apertura", "2026-11-01T23:59:59.000Z"], ["a", "visita", "2026-11-02T00:00:00.000Z"]]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);
    expect(await filaDe("2026-11-01")).toMatchObject({ nuevos: 1, vuelven_1: 1, activos: 0 });
  });

  it("no cierra un día cuya semana no ha terminado", async () => {
    await sembrar([["a", "apertura", "2026-11-13"]]);   // hoy − 7
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(false);
    expect(await fechasCerradas()).toEqual([]);
  });

  it("un día por pasada, el más antiguo primero", async () => {
    await sembrar([["a", "apertura", "2026-11-02"], ["b", "apertura", "2026-11-01"]]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);
    expect(await fechasCerradas()).toEqual(["2026-11-01"]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);
    expect(await fechasCerradas()).toEqual(["2026-11-01", "2026-11-02"]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(false);
  });

  it("una fila cerrada no cambia aunque luego se borre la cuenta", async () => {
    await sembrar([["a", "apertura", "2026-11-01"], ["a", "visita", "2026-11-02"]]);
    await cerrarMetricas(env.DB, AHORA);
    const antes = await filaDe("2026-11-01");
    await env.DB.batch(sentenciasBorrarUsuarios(env, ["a"], AHORA));
    expect(await diasConEventos()).toEqual([]);
    expect(await filaDe("2026-11-01")).toEqual(antes);
    expect(antes).toMatchObject({ nuevos: 1, vuelven_1: 1 });
  });

  it("borra los eventos de más de 30 días, y nunca antes de cerrar su día", async () => {
    await sembrar([
      ["a", "apertura", "2026-10-10"], ["a", "visita", "2026-10-11"],   // hoy − 41, sin cerrar
      ["b", "visita", "2026-10-21"],                                     // hoy − 30: se queda
      ["c", "visita", "2026-11-15"],                                     // abierto
    ]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);
    expect(await fechasCerradas()).toEqual(["2026-10-10"]);
    expect(await diasConEventos()).toEqual(["2026-10-10", "2026-10-11", "2026-10-21", "2026-11-15"]);
    expect(await filaDe("2026-10-10")).toMatchObject({ nuevos: 1, vuelven_1: 1 });
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);   // el 10-11
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);   // el 10-21
    expect(await fechasCerradas()).toEqual(["2026-10-10", "2026-10-11", "2026-10-21"]);
    expect(await diasConEventos()).toEqual(["2026-10-10", "2026-10-11", "2026-10-21", "2026-11-15"]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(true);   // ahora sí, borra
    expect(await diasConEventos()).toEqual(["2026-10-21", "2026-11-15"]);
    expect(await cerrarMetricas(env.DB, AHORA)).toBe(false);
  });

  it("la tarea programada lo hace como un paso más", async () => {
    await sembrar([["a", "apertura", "2026-11-01"]]);
    await sinTemporadasPorCerrar(AHORA);
    const sinFetch = (() => { throw new Error("no debería enviar nada"); }) as unknown as typeof fetch;
    await tareaProgramada(env, AHORA, sinFetch);
    expect(await fechasCerradas()).toEqual(["2026-11-01"]);
  });

  it("como mucho tres consultas por llamada", async () => {
    await sembrar([["a", "apertura", "2026-10-01"], ["b", "visita", "2026-11-15"]]);
    const usadas: number[] = [];
    for (let k = 0; k < 3; k++) {   // cierra, borra y no hace nada
      const { db, consultas } = contarConsultas();
      await cerrarMetricas(db, AHORA);
      usadas.push(consultas());
    }
    expect(await diasConEventos()).toEqual(["2026-11-15"]);
    expect(Math.max(...usadas)).toBeLessThanOrEqual(3);
  });
});
