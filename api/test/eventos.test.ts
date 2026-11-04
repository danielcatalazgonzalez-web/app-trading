import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apuntarEvento, sentenciaEvento } from "../src/eventos";
import { decodificarSub, fila, nuevaSesion, responder, sembrarCompletos, token } from "./ayudas";

const AHORA = Date.parse("2026-11-03T10:00:00Z");
const DIA_MS = 86_400_000;

/** Los eventos de un usuario, como «tipo día», ordenados. */
async function eventosDe(usuario: string): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT tipo, dia FROM eventos WHERE usuario = ? ORDER BY tipo, dia").bind(usuario).all<{ tipo: string; dia: string }>();
  return results.map((e) => `${e.tipo} ${e.dia}`);
}

async function crearUsuario(id = crypto.randomUUID(), anonimo = 1): Promise<string> {
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, ?, ?)").bind(id, anonimo, new Date(AHORA).toISOString()).run();
  return id;
}

const insertarRespuesta = (usuario: string, creada: string) => env.DB.prepare(
  "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, 'x', 1, 'dudo', 0, 0, ?)",
).bind(usuario, crypto.randomUUID(), creada).run();

beforeEach(async () => {
  await env.DB.batch(["eventos", "metricas_dia", "diarios_jugados", "respuestas", "sesion_setups", "sesiones"]
    .map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("tablas y disparadores de los eventos", () => {
  it("sentenciaEvento apunta una vez por usuario los de una vez y una por día los diarios", async () => {
    const u = await crearUsuario();
    await env.DB.batch([
      sentenciaEvento(env.DB, u, "apertura", AHORA),
      sentenciaEvento(env.DB, u, "apertura", AHORA + 1000),
      sentenciaEvento(env.DB, u, "apertura", AHORA + DIA_MS),
      sentenciaEvento(env.DB, u, "visita", AHORA),
      sentenciaEvento(env.DB, u, "visita", AHORA + 1000),
      sentenciaEvento(env.DB, u, "visita", AHORA + DIA_MS),
    ]);
    expect(await eventosDe(u)).toEqual(["apertura 2026-11-03", "visita 2026-11-03", "visita 2026-11-04"]);
    const fila = await env.DB.prepare("SELECT creado FROM eventos WHERE usuario = ? AND tipo = 'apertura'").bind(u).first<{ creado: string }>();
    expect(fila?.creado).toBe("2026-11-03T10:00:00.000Z");
  });

  it("apuntarEvento no lanza si la tabla falla", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const roto = { prepare: () => { throw new Error("sin tabla"); } } as unknown as D1Database;
    await expect(apuntarEvento(roto, "u", "visita", AHORA)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("apuntarEvento apunta el evento", async () => {
    const u = await crearUsuario();
    await apuntarEvento(env.DB, u, "registro", AHORA);
    expect(await eventosDe(u)).toEqual(["registro 2026-11-03"]);
  });

  it("la primera respuesta apunta primer_ejercicio, las siguientes no", async () => {
    const u = await crearUsuario();
    await insertarRespuesta(u, "2026-11-01T23:59:59.000Z");
    await insertarRespuesta(u, "2026-11-02T08:00:00.000Z");
    expect(await eventosDe(u)).toEqual(["primer_ejercicio 2026-11-01"]);
  });

  it("una respuesta por la API también lo apunta", async () => {
    const f = fila(9100, { activo: "evt1" });
    await sembrarCompletos([f]);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["evt1"] } });
    expect((await responder(t, s.id, f.id, "dudo")).status).toBe(201);
    const eventos = await eventosDe(decodificarSub(t));
    expect(eventos.filter((e) => e.startsWith("primer_ejercicio"))).toHaveLength(1);
  });

  it("completar el reto diario apunta reto_diario el día en que se completa", async () => {
    const u = await crearUsuario();
    const sesion = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(sesion, u, "2026-11-02T22:00:00.000Z"),
      env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion) VALUES (?, '2026-11-02', ?)").bind(u, sesion),
    ]);
    await env.DB.prepare("UPDATE diarios_jugados SET completado = '2026-11-03T10:00:00.000Z' WHERE usuario = ?").bind(u).run();
    await env.DB.prepare("UPDATE diarios_jugados SET completado = '2026-11-04T10:00:00.000Z' WHERE usuario = ?").bind(u).run();
    expect(await eventosDe(u)).toEqual(["reto_diario 2026-11-03"]);
  });
});
