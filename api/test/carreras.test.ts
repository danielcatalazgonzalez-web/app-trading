/**
 * Topes que se pasaban con peticiones a la vez (auditoría del 2026-11-04, §3.2.5, arnés D): se contaba primero y se
 * guardaba después. Ahora la condición va dentro del propio INSERT … SELECT … WHERE, y ninguno se pasa.
 */
import { MAX_DUELOS_ABIERTOS, SETUPS_DUELO } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { MAX_INVITADO } from "../src/acceso";
import { MAX_POR_DIA, MAX_POR_MINUTO } from "../src/limites";
import { MAX_SESIONES_HORA } from "../src/sesiones";
import {
  conApodo, decodificarSub, fila, nuevaSesion, pedir, responder, retirarCatalogo, sembrarCompletos, token, vaciarTablasRangos,
} from "./ayudas";

let base = 400_000;
async function sembrar(n: number): Promise<void> {
  const desde = (base += 1000);
  await sembrarCompletos(Array.from({ length: n }, (_, i) => fila(desde + i)));
}
const contar = async (sql: string, ...valores: unknown[]) => (await env.DB.prepare(sql).bind(...valores).first<{ n: number }>())!.n;
const hace = (ms: number) => new Date(Date.now() - ms).toISOString();

beforeEach(async () => {
  await vaciarTablasRangos();
  await retirarCatalogo();
});

it("el invitado no pasa de sus 20 setups de prueba aunque mande 30 respuestas a la vez (arnés D)", async () => {
  await sembrar(40);
  const g = await token({ proveedor: "anonymous" });
  const sesiones = [await nuevaSesion(g, { tamano: 10 }), await nuevaSesion(g, { tamano: 10 }), await nuevaSesion(g, { tamano: 10 })];
  const rs = await Promise.all(sesiones.flatMap((s) => s.setups.map((x) => responder(g, s.id, x, "entraria"))));
  expect(await contar("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ?", decodificarSub(g))).toBe(MAX_INVITADO);
  expect(rs.filter((r) => r.status === 201)).toHaveLength(MAX_INVITADO);
  expect(new Set(rs.filter((r) => r.status !== 201).map((r) => r.status))).toEqual(new Set([403]));
});

it("nadie pasa de 30 respuestas por minuto aunque las mande a la vez", async () => {
  await sembrar(40);
  const t = await token();
  const s = await nuevaSesion(t, { tamano: 40 });
  const rs = await Promise.all(s.setups.map((x) => responder(t, s.id, x, "entraria")));
  expect(await contar("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ?", decodificarSub(t))).toBe(MAX_POR_MINUTO);
  const rechazada = rs.find((r) => r.status !== 201)!;
  expect(rechazada.status).toBe(429);
  expect(await rechazada.json()).toMatchObject({ codigo: "limite_minuto" });
});

it("nadie pasa del tope de respuestas del día aunque las mande a la vez", async () => {
  await sembrar(10);
  const t = await token();
  const id = decodificarSub(t);
  // las del día, hace un rato (fuera del minuto): faltan 4 para el tope
  for (let i = 0; i < MAX_POR_DIA - 4; i += 50) {
    await env.DB.batch(Array.from({ length: Math.min(50, MAX_POR_DIA - 4 - i) }, (_, j) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, 'relleno', 1, 'dudo', 0, 0, ?)",
    ).bind(id, `relleno-${id}-${i + j}`, hace(600_000))));
  }
  const s = await nuevaSesion(t, { tamano: 10 });
  await Promise.all(s.setups.map((x) => responder(t, s.id, x, "entraria")));
  expect(await contar("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ?", id)).toBe(MAX_POR_DIA);
});

it("con el tope del día lleno, la siguiente respuesta da 429 (bajado a 200 por las cuentas secundarias)", async () => {
  expect(MAX_POR_DIA).toBe(200);
  await sembrar(1);
  const t = await token();
  const id = decodificarSub(t);
  await env.DB.batch(Array.from({ length: 50 }, (_, j) => env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     SELECT ?, ? || '-' || value, 'relleno', 1, 'dudo', 0, 0, ? FROM json_each(?)`,
  ).bind(id, `relleno-${id}-${j}`, hace(600_000), JSON.stringify([1, 2, 3, 4]))));
  const s = await nuevaSesion(t, { tamano: 1 });
  const r = await responder(t, s.id, s.setups[0], "entraria");
  expect(r.status).toBe(429);
  expect(await r.json()).toMatchObject({ codigo: "limite_dia" });
});

it("nadie pasa de 20 sesiones por hora aunque las cree a la vez", async () => {
  await sembrar(20);
  const t = await token();
  const id = decodificarSub(t);
  await env.DB.batch(Array.from({ length: MAX_SESIONES_HORA - 2 }, () => env.DB.prepare(
    "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 1)",
  ).bind(crypto.randomUUID(), id, hace(600_000))));
  const rs = await Promise.all(Array.from({ length: 5 }, () => pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 2 } })));
  expect(await contar("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ?", id)).toBe(MAX_SESIONES_HORA);
  expect(rs.filter((r) => r.status === 201)).toHaveLength(2);
  expect(new Set(rs.filter((r) => r.status !== 201).map((r) => r.status))).toEqual(new Set([429]));
  // la rechazada no deja setups sueltos de una sesión que no existe
  expect(await contar("SELECT COUNT(*) AS n FROM sesion_setups WHERE sesion NOT IN (SELECT id FROM sesiones)")).toBe(0);
});

it("nadie pasa de 10 duelos abiertos aunque los cree a la vez", async () => {
  await sembrar(SETUPS_DUELO * (MAX_DUELOS_ABIERTOS + 3));
  const a = await conApodo();
  for (let i = 0; i < MAX_DUELOS_ABIERTOS - 2; i++) expect((await pedir("POST", "/api/duelos", { token: a.t })).status).toBe(201);
  const rs = await Promise.all(Array.from({ length: 5 }, () => pedir("POST", "/api/duelos", { token: a.t })));
  expect(await contar("SELECT COUNT(*) AS n FROM duelos WHERE retador = ? AND estado = 'abierto'", a.id)).toBe(MAX_DUELOS_ABIERTOS);
  expect(await contar("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND tipo = 'duelo'", a.id)).toBe(MAX_DUELOS_ABIERTOS);
  expect(rs.filter((r) => r.status === 201)).toHaveLength(2);
  expect(new Set(rs.filter((r) => r.status !== 201).map((r) => r.status))).toEqual(new Set([409]));
});

// revisión final: Entrenar miraba si el setup estaba reservado y luego guardaba; un examen creado justo en medio (con
// más de 10 sesiones de Entrenar abiertas, la puerta 1 no lo ve) se llevaba un setup cuyo resultado ya se había enseñado
it("si otro modo reserva el setup entre la comprobación y el guardado, Entrenar no lo guarda ni enseña su resultado", async () => {
  await sembrar(5);
  const t = await token();
  const usuario = decodificarSub(t);
  const s = await nuevaSesion(t, { tamano: 5 });
  const [x] = s.setups;
  const examen = crypto.randomUUID();
  const reservar = () => env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', 1, '{}', ?, 30)")
      .bind(examen, usuario, new Date().toISOString()),
    env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(examen, x),
  ]);
  // el examen llega justo antes del INSERT de la respuesta
  const enMedio = new Proxy(env.DB, { get(db, k) {
    if (k === "prepare") {
      return (sql: string) => (!sql.startsWith("INSERT INTO respuestas") ? db.prepare(sql) : {
        bind: (...valores: unknown[]) => ({ run: async () => { await reservar(); return db.prepare(sql).bind(...valores).run(); } }),
      });
    }
    const v = Reflect.get(db, k);
    return typeof v === "function" ? v.bind(db) : v;
  } });
  const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: x, decision: "entraria" }, entorno: { DB: enMedio } });
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "reservado" });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first()).toEqual({ n: 0 });
});
