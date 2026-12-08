import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apuntarEvento, sentenciaEvento } from "../src/eventos";
import { borrarInvitadosInactivos } from "../src/limpieza";
import { decodificarSub, fila, nuevaSesion, pedir, responder, sembrarCompletos, token } from "./ayudas";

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

const hoy = () => new Date().toISOString().slice(0, 10);
const ayer = () => new Date(Date.now() - DIA_MS).toISOString().slice(0, 10);
const alta = (t: string) => pedir("POST", "/api/alta", { token: t, cuerpo: { turnstile: "valido" } });
const apuntar = (usuario: string, tipo: string, dia: string) =>
  env.DB.prepare("INSERT INTO eventos (usuario, tipo, dia, creado) VALUES (?, ?, ?, ?)").bind(usuario, tipo, dia, `${dia}T08:00:00.000Z`).run();

describe("apertura, visita y registro; fusión y borrado", () => {
  it("el alta de un invitado apunta apertura; repetir el alta no", async () => {
    const t = await token({ proveedor: "anonymous", alta: false });
    expect((await alta(t)).status).toBe(201);
    expect((await alta(t)).status).toBe(200);
    expect(await eventosDe(decodificarSub(t))).toEqual([`apertura ${hoy()}`]);
  });

  it("el alta ya registrada apunta apertura y registro", async () => {
    const t = await token({ alta: false });
    expect((await alta(t)).status).toBe(201);
    expect(await eventosDe(decodificarSub(t))).toEqual([`apertura ${hoy()}`, `registro ${hoy()}`]);
  });

  it("GET /api/yo apunta una visita al día", async () => {
    const t = await token({ proveedor: "anonymous" });
    expect((await pedir("GET", "/api/yo", { token: t })).status).toBe(200);
    expect((await pedir("GET", "/api/yo", { token: t })).status).toBe(200);
    expect(await eventosDe(decodificarSub(t))).toEqual([`visita ${hoy()}`]);
  });

  it("pasar de invitado a registrado apunta registro una vez", async () => {
    const sub = crypto.randomUUID();
    const invitado = await token({ sub, proveedor: "anonymous", alta: false });
    expect((await alta(invitado)).status).toBe(201);
    const registrado = await token({ sub, proveedor: "anonymous", identidades: { "google.com": ["123"] }, alta: false });
    await pedir("GET", "/api/yo", { token: registrado });
    await pedir("GET", "/api/yo", { token: registrado });
    expect(await eventosDe(sub)).toEqual([`apertura ${hoy()}`, `registro ${hoy()}`, `visita ${hoy()}`]);
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ anonimo: 0 });
  });

  it("un pase viejo de invitado entre medias no vuelve a apuntar el registro", async () => {
    const sub = crypto.randomUUID();
    const invitado = await token({ sub, proveedor: "anonymous", alta: false });
    expect((await alta(invitado)).status).toBe(201);
    const registrado = await token({ sub, proveedor: "anonymous", identidades: { "google.com": ["123"] }, alta: false });
    for (const t of [registrado, invitado, registrado]) expect((await pedir("GET", "/api/yo", { token: t })).status).toBe(200);
    expect(await eventosDe(sub)).toEqual([`apertura ${hoy()}`, `registro ${hoy()}`, `visita ${hoy()}`]);
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ anonimo: 0 });
  });

  it("la fusión descarta la apertura del invitado y pasa sus visitas sin repetir día", async () => {
    const inv = await token({ proveedor: "anonymous" });
    const cuenta = await token();
    const [i, c] = [decodificarSub(inv), decodificarSub(cuenta)];
    await apuntar(i, "apertura", ayer());
    await apuntar(i, "visita", ayer());
    await apuntar(i, "visita", hoy());
    await apuntar(c, "apertura", "2026-10-01");
    await apuntar(c, "visita", hoy());
    expect((await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } })).status).toBe(200);
    expect(await eventosDe(c)).toEqual(["apertura 2026-10-01", `visita ${ayer()}`, `visita ${hoy()}`]);
    expect(await eventosDe(i)).toEqual([]);
  });

  it("borrar la cuenta borra sus eventos", async () => {
    const t = await token();
    const u = decodificarSub(t);
    await apuntar(u, "apertura", hoy());
    await apuntar(u, "visita", hoy());
    expect((await pedir("DELETE", "/api/cuenta", { token: t })).status).toBe(204);
    expect(await eventosDe(u)).toEqual([]);
  });

  it("la limpieza de invitados borra sus eventos", async () => {
    const viejo = new Date(Date.now() - 100 * DIA_MS).toISOString();
    const u = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, 1, ?)").bind(u, viejo).run();
    await apuntar(u, "apertura", viejo.slice(0, 10));
    expect(await borrarInvitadosInactivos(env, Date.now())).toBeGreaterThanOrEqual(1);
    expect(await eventosDe(u)).toEqual([]);
  });
});

describe("las consultas por usuario usan un índice (revisión final)", () => {
  /** El plan de SQLite de una sentencia: «SCAN eventos» es recorrer la tabla entera (D1 cobra por fila leída). */
  const plan = async (sql: string, ...valores: unknown[]) =>
    (await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(...valores).all<{ detail: string }>()).results.map((r) => r.detail).join(" | ");

  it("borrar, mover y descartar los eventos de un usuario no recorre la tabla", async () => {
    for (const [sql, valores] of [
      ["DELETE FROM eventos WHERE usuario IN (?, ?)", ["a", "b"]],
      ["UPDATE OR IGNORE eventos SET usuario = ?2 WHERE usuario = ?1 AND tipo <> 'apertura'", ["a", "b"]],
      ["DELETE FROM eventos WHERE usuario = ?", ["a"]],
    ] as const) {
      expect(await plan(sql, ...valores), sql).not.toMatch(/SCAN eventos/);
    }
  });

  it("las cifras de un día buscan cada evento por su usuario", async () => {
    const { SQL_CIFRAS_DIA } = await import("../src/metricas");
    // cada «¿hizo X este nuevo?» va por (usuario, tipo, dia), no por todos los eventos de sus 7 días
    expect(await plan(SQL_CIFRAS_DIA, "2026-11-01")).not.toMatch(/SEARCH e EXISTS USING INDEX eventos_dia/);
  });
});
