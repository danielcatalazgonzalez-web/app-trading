import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { elegirNoVistos } from "../src/examenes";
import {
  TOPE_CONSULTAS, catalogo24, contarConsultas, decodificarSub, fila, nuevaSesion, pedir, responder, sembrarCompletos, sembrarFilas, sembrarMes,
  token,
} from "./ayudas";

describe("examen", () => {
  it("crear uno de 100 no pasa del tope de consultas de D1: la lista va de 33 en 33 (auditoría del 2026-10-28, §3.6)", async () => {
    await sembrarCompletos(Array.from({ length: 100 }, (_, i) => fila(i + 900_000, { activo: "tope1" })));   // con sus ficheros: las demás pruebas pueden sacarlos
    const t = await token();
    const { db, consultas } = contarConsultas();
    const r = await pedir("POST", "/api/sesiones", {
      token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 100, filtros: { activos: ["tope1"] } }, entorno: { DB: db },
    });
    expect(r.status).toBe(201);
    const { id, setups } = await r.json<{ id: string; setups: string[] }>();
    expect(setups).toHaveLength(100);
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
    expect(await (await pedir("GET", "/api/sesiones/actual", { token: t })).json()).toMatchObject({ id, setups });   // en su orden
  });

  it("dos peticiones a la vez no abren dos exámenes: una da 409 (auditoría del 2026-10-28, §3.5)", async () => {
    await sembrarCompletos(Array.from({ length: 60 }, (_, i) => fila(i + 920_000, { activo: "doble1" })));
    const t = await token();
    const usuario = decodificarSub(t);
    const crear = () => pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 30, filtros: { activos: ["doble1"] } } });
    const [a, b] = await Promise.all([crear(), crear()]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await (a.status === 409 ? a : b).json()).toMatchObject({ codigo: "examen_abierto" });
    const abiertos = "SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND tipo = 'examen' AND estado = 'en_curso'";
    expect(await env.DB.prepare(abiertos).bind(usuario).first()).toEqual({ n: 1 });
    // y aunque alguien se saltara la comprobación, la base de datos no admite un segundo examen abierto
    await expect(env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', 1, '{}', ?, 30)")
      .bind(crypto.randomUUID(), usuario, new Date().toISOString()).run()).rejects.toThrow(/UNIQUE constraint failed: sesiones\.usuario/);
  });

  it("crea un examen solo con setups no vistos y responde sin resultado", async () => {
    await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 1)));
    const t = await token();
    const previa = await nuevaSesion(t, { tamano: 5 });
    for (const s of previa.setups) await responder(t, previa.id, s, "dudo");
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
    expect(e.setups).toHaveLength(30);
    expect(e.setups.some((s) => previa.setups.includes(s))).toBe(false);
    const r = await responder(t, e.id, e.setups[0], "entraria");
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ ok: true });
    const repetida = await responder(t, e.id, e.setups[0], "entraria");
    expect(repetida.status).toBe(409);
    expect(JSON.stringify(await repetida.json())).not.toMatch(/"(compra|venta)":\{|"toca"|despues/);
    const antes = await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[1]}/antes`, { token: t });
    expect(JSON.stringify(await antes.json())).not.toMatch(/"(compra|venta)":\{|"toca"/);
  });

  it("sin setups suficientes: 422 con disponibles y no queda ningún examen abierto", async () => {
    await sembrarCompletos(Array.from({ length: 10 }, (_, i) => fila(i + 200, { activo: "eurusd" })));
    const t = await token();
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 30, filtros: { activos: ["eurusd"] } } });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ codigo: "sin_setups", disponibles: 10 });
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);
  });

  it("los intentos sin setups suficientes cuentan para el tope: el 21.º en una hora da 429", async () => {
    await sembrarCompletos(Array.from({ length: 10 }, (_, i) => fila(i + 250, { activo: "gbpusd" })));
    const t = await token();
    const intento = () => pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 30, filtros: { activos: ["gbpusd"] } } });
    for (let i = 0; i < 20; i++) expect((await intento()).status).toBe(422);
    const r = await intento();
    expect(r.status).toBe(429);
    expect(await r.json()).toMatchObject({ codigo: "limite_sesiones" });
    // Ni examen abierto ni exámenes fantasma en el historial.
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);
    expect(await (await pedir("GET", "/api/examenes", { token: t })).json()).toEqual([]);
  });

  it("un solo examen abierto; al responder el último se cierra solo; terminar es idempotente", async () => {
    await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 300)));
    const t = await token();
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
    const actual = await (await pedir("GET", "/api/sesiones/actual", { token: t })).json();
    expect(actual).toMatchObject({ id: e.id, nivel: 1, tamano: 30, setups: e.setups, respondidos: [] });
    const otro = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 30 } });
    expect(otro.status).toBe(409);
    expect(await otro.json()).toMatchObject({ codigo: "examen_abierto" });
    for (const s of e.setups) expect((await responder(t, e.id, s, "entraria")).status).toBe(201);
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);   // se cerró solo
    const r1 = await (await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).json();
    const r2 = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
    expect(r1).toMatchObject({ id: e.id, respondidas: 30, completa: true, posicion: { percentil: null, comparables: 0 } });
    expect(r2.veredicto).toEqual(r1.veredicto);
    expect(r1.setups).toHaveLength(30);
  });

  it("«Terminar ahora» con 5 respuestas: incompleto y datos insuficientes; responder después → examen_cerrado", async () => {
    await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 400)));
    const t = await token();
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
    for (const s of e.setups.slice(0, 5)) await responder(t, e.id, s, "dudo");
    const rev = await (await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).json();
    expect(rev).toMatchObject({ respondidas: 5, completa: false, veredicto: { estado: "datos_insuficientes" }, dudas: { total: 5 } });
    const r = await responder(t, e.id, e.setups[6], "dudo");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "examen_cerrado" });
    expect((await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).status).toBe(200);
  });

  it("la revisión de un examen abierto o ajeno no existe (404)", async () => {
    await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(i + 600)));
    const t = await token();
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
    expect((await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).status).toBe(404);
    expect((await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: await token() })).status).toBe(404);
  });
});

describe("elegirNoVistos", () => {
  it("con dos activos elegidos, el examen mezcla los dos (no se llena con el primero)", async () => {
    await sembrarFilas(catalogo24(80_000));
    const ids = await elegirNoVistos(env.DB, "lector6", { activos: ["act01", "act02"] }, 60, 222_333_444);
    expect(ids).toHaveLength(60);
    const { results } = await env.DB.prepare(
      `SELECT activo, COUNT(*) AS n FROM setups WHERE id IN (${ids.map(() => "?").join(", ")}) GROUP BY activo`,
    ).bind(...ids).all<{ activo: string; n: number }>();
    const porActivo = Object.fromEntries(results.map((r) => [r.activo, r.n]));
    expect(porActivo.act01).toBeGreaterThanOrEqual(15);
    expect(porActivo.act02).toBeGreaterThanOrEqual(15);
  });

  it("con 24 activos, un examen de 60 de un activo y una estrategia encuentra 60 no vistos", async () => {
    await sembrarFilas(catalogo24(70_000));
    const ids = await elegirNoVistos(env.DB, "lector4", { activos: ["act05"], estrategias: ["bollinger"] }, 60, 987_654_321);
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
  });

  it("los setups de lo abierto se piden una vez, no en cada trozo de candidatos (límite de consultas de D1)", async () => {
    await sembrarFilas(catalogo24(100_000));
    const consultas: string[] = [];
    const db = new Proxy(env.DB, {
      get(o, k) {
        if (k === "prepare") return (sql: string) => (consultas.push(sql), o.prepare(sql));
        const v = Reflect.get(o, k, o);
        return typeof v === "function" ? v.bind(o) : v;
      },
    });
    const ids = await elegirNoVistos(db, "lector7", { activos: ["act07"] }, 200, 123_456_789);
    expect(ids).toHaveLength(200);
    expect(consultas.filter((q) => q.includes("FROM respuestas")).length).toBeGreaterThan(1);   // varios trozos
    expect(consultas.filter((q) => q.includes("sesion_setups"))).toHaveLength(1);
  });
});

it("el examen no saca setups de un reto abierto", async () => {
  await sembrarMes({ activo: "fon12", base: 730_000, n: 40 });   // con tiempos: el reto se los queda todos
  await sembrarCompletos(Array.from({ length: 30 }, (_, i) => fila(731_000 + i, { activo: "fon12" })));   // sin tiempos
  const t = await token();
  const reto = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["fon12"] } });
  expect(reto.status).toBe(201);
  const { id } = await reto.json<{ id: string }>();
  const lista = new Set((await env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ?").bind(id).all<{ setup: string }>())
    .results.map((f) => f.setup));
  expect(lista.size).toBe(40);
  const e = await nuevaSesion(t, { tipo: "examen", tamano: 30, filtros: { activos: ["fon12"] } });
  expect(e.setups.filter((x) => lista.has(x))).toEqual([]);
});
