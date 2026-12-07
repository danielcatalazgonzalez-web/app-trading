import { type DecisionRevelada, SETUPS_SEMANAL, crearAleatorio, periodoAnterior, periodoDe } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { tareaProgramada } from "../src/avisos";
import type { EstadoSemanal } from "../src/semanal";
import {
  TOPE_CONSULTAS, conApodo, contarConsultas, contarLecturasR2, pedir, ponerSpreadAlto, responder, sembrarSemanal, token, vaciarTablasRangos,
} from "./ayudas";

beforeEach(async () => {
  await vaciarTablasRangos();
  await env.DB.prepare("DELETE FROM reserva_diario").run();
});

let base = 600_000;
const sembrar = (o: { activos?: number; porActivo?: number } = {}) => sembrarSemanal({ ...o, base: (base += 1000) });
const empezar = (t: string) => pedir("POST", "/api/semanal", { token: t });
interface SesionSemanal { sesion: string; setups: string[]; respondidos: string[] }
const estado = async (t: string) => (await pedir("GET", "/api/semanal", { token: t })).json<EstadoSemanal>();

it("el torneo de la semana es el mismo para todos: 20 setups de activos distintos, de la reserva del torneo y en el mismo orden", async () => {
  await sembrar();
  const [a, b] = [await conApodo(), await conApodo()];
  const ra = await empezar(a.t);
  expect(ra.status).toBe(201);
  const de = await ra.json<SesionSemanal>();
  const deB = await (await empezar(b.t)).json<SesionSemanal>();
  expect(de.setups).toHaveLength(SETUPS_SEMANAL);
  expect(deB.setups).toEqual(de.setups);
  expect(de.respondidos).toEqual([]);
  expect(deB.sesion).not.toBe(de.sesion);
  const lista = de.setups.map(() => "?").join(", ");
  const activos = await env.DB.prepare(`SELECT COUNT(DISTINCT activo) AS n FROM setups WHERE id IN (${lista})`).bind(...de.setups).first<{ n: number }>();
  expect(activos!.n).toBe(SETUPS_SEMANAL);
  const reserva = await env.DB.prepare(`SELECT COUNT(*) AS n FROM reserva_diario WHERE uso = 'semanal' AND estado = 'usado' AND setup IN (${lista})`)
    .bind(...de.setups).first<{ n: number }>();
  expect(reserva!.n).toBe(SETUPS_SEMANAL);
  const e = await estado(a.t);
  expect(e).toMatchObject({ semana: periodoDe("semana", Date.now()).clave, participantes: 0, terminados: 0, tuyo: { sesion: de.sesion, contestados: 0 },
                            anterior: null, bloqueo: null });
  expect(e.cierra).toBe(new Date(periodoDe("semana", Date.now()).fin).toISOString());
});

it("sin apodo u oculto no se puede jugar, ni como invitado", async () => {
  await sembrar();
  const sinApodo = await conApodo({ apodo: null });
  const oculto = await conApodo({ oculto: true });
  expect((await empezar(sinApodo.t)).status).toBe(403);
  expect(await (await empezar(sinApodo.t)).json()).toMatchObject({ codigo: "sin_apodo" });
  expect(await (await empezar(oculto.t)).json()).toMatchObject({ codigo: "oculto" });
  expect((await estado(oculto.t)).bloqueo).toBe("oculto");
  expect((await estado(sinApodo.t)).bloqueo).toBe("sin_apodo");
  const invitado = await token({ proveedor: "anonymous" });
  expect(await (await empezar(invitado)).json()).toMatchObject({ codigo: "solo_registrados" });
});

it("empezar dos veces devuelve la misma sesión, también si llegan a la vez", async () => {
  await sembrar();
  const a = await conApodo();
  const [r1, r2] = await Promise.all([empezar(a.t), empezar(a.t)]);
  const [s1, s2] = [await r1.json<SesionSemanal>(), await r2.json<SesionSemanal>()];
  expect(s1.sesion).toBe(s2.sesion);
  expect([r1.status, r2.status].sort()).toEqual([200, 201]);
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND tipo = 'semanal'").bind(a.id).first<{ n: number }>())!.n).toBe(1);
});

it("contestar no enseña nada: ni R, ni el resultado del setup, ni Progreso; solo cuenta que juegas", async () => {
  await sembrar();
  const a = await conApodo();
  const { sesion, setups } = await (await empezar(a.t)).json<SesionSemanal>();
  const r = await responder(a.t, sesion, setups[0], "compra");
  expect(r.status).toBe(201);
  expect(await r.json()).toEqual({ ok: true });
  expect((await pedir("GET", `/api/sesiones/${sesion}/setups/${setups[0]}/resultado`, { token: a.t })).status).toBe(404);
  const progreso = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: a.t })).json<{ decisiones: DecisionRevelada[] }>();
  expect(progreso.decisiones).toEqual([]);
  const e = await estado(a.t);
  expect(e).toMatchObject({ participantes: 1, terminados: 0, tuyo: { sesion, contestados: 1 } });
  expect(JSON.stringify(e)).not.toMatch(/r_total|rTotal|cifra|1\.2/);
  const otra = await (await empezar(a.t)).json<SesionSemanal>();
  expect(otra.respondidos).toEqual([setups[0]]);
});

it("el mismo setup dos veces no cuenta dos veces", async () => {
  await sembrar();
  const a = await conApodo();
  const { sesion, setups } = await (await empezar(a.t)).json<SesionSemanal>();
  await responder(a.t, sesion, setups[0], "compra");
  const otra = await responder(a.t, sesion, setups[0], "venta");
  expect(otra.status).toBe(409);
  expect(await otra.json()).toEqual({ error: "Este setup ya está respondido", codigo: "respondido" });
  expect(await env.DB.prepare("SELECT contestados, r_total FROM semanal_participantes WHERE sesion = ?").bind(sesion).first())
    .toEqual({ contestados: 1, r_total: 1.2 });
  expect(await env.DB.prepare("SELECT compras, ventas, r_compra FROM semanal_setups WHERE setup = ?").bind(setups[0]).first())
    .toEqual({ compras: 1, ventas: 0, r_compra: 1.2 });
});

it("pasado el domingo a las 23:59 UTC no se puede contestar, aunque la tarea aún no haya cerrado la semana", async () => {
  const filas = await sembrar();
  const a = await conApodo();
  const pasada = periodoAnterior("semana", periodoDe("semana", Date.now()).clave);
  const sesion = crypto.randomUUID();
  const setup = filas[0].id;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO semanales (semana, intento, creado) VALUES (?, 'x', ?)").bind(pasada, new Date().toISOString()),
    env.DB.prepare("INSERT INTO semanal_setups (semana, orden, setup) VALUES (?, 0, ?)").bind(pasada, setup),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'semanal', 2, ?, ?, 20)")
      .bind(sesion, a.id, JSON.stringify({ semana: pasada }), new Date().toISOString()),
    env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(sesion, setup),
    env.DB.prepare("INSERT INTO semanal_participantes (semana, usuario, sesion) VALUES (?, ?, ?)").bind(pasada, a.id, sesion),
  ]);
  const r = await responder(a.t, sesion, setup, "compra");
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "semanal_cerrado" });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(sesion).first()).toEqual({ n: 0 });
});

it("con menos de 20 activos en la reserva del torneo no hay torneo", async () => {
  await sembrar({ activos: SETUPS_SEMANAL - 1 });
  const a = await conApodo();
  expect((await pedir("GET", "/api/semanal", { token: a.t })).status).toBe(503);
  expect(await (await empezar(a.t)).json()).toMatchObject({ codigo: "sin_semanal" });
});

it("empezar y contestar se quedan por debajo del tope de consultas", async () => {
  await sembrar();
  const a = await conApodo();
  const { db, consultas } = contarConsultas();
  const r = await pedir("POST", "/api/semanal", { token: a.t, entorno: { DB: db } });
  expect(r.status).toBe(201);
  expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  const { sesion, setups } = await r.json<SesionSemanal>();
  const contar = contarConsultas();
  const respuesta = await pedir("POST", "/api/respuestas", { token: a.t, cuerpo: { sesion, setup: setups[0], decision: "no_operar" }, entorno: { DB: contar.db } });
  expect(respuesta.status).toBe(201);
  expect(contar.consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
});

// El spread por encima de medio stop (informe del 2026-12-07, punto 1b): el torneo no elige esos setups.
const semana = () => periodoDe("semana", Date.now()).clave;
const claveDespues = (setup: string) => `despues/${setup}.json.gz`;
const estadoEnReserva = async (setup: string) => (await env.DB.prepare("SELECT estado FROM reserva_diario WHERE setup = ?").bind(setup)
  .first<{ estado: string }>())?.estado;
const quemadosEnReserva = async () => (await env.DB.prepare("SELECT setup FROM reserva_diario WHERE estado = 'quemado' ORDER BY setup")
  .all<{ setup: string }>()).results.map((r) => r.setup);

/**
 * El primer libre de cada activo de la reserva del torneo, barajados con la semilla de la semana como lo hacía el código
 * de antes, con `pasos` vueltas de su Fisher-Yates: con 20, el torneo de antes; con todas, la lista entera de la que
 * salen los que entran en lugar de un activo sin ninguno bueno.
 */
async function cabezasBarajadas(pasos = Infinity): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT setup FROM (
       SELECT setup, activo, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento, setup) AS n
       FROM reserva_diario WHERE estado = 'libre' AND uso = 'semanal'
     ) WHERE n = 1 ORDER BY activo`,
  ).all<{ setup: string }>();
  const azar = crearAleatorio(Math.floor(Date.parse(semana()) / 86_400_000));
  const candidatos = results.map((r) => r.setup);
  for (let k = 0; k < Math.min(pasos, candidatos.length); k++) {
    const x = k + Math.floor(azar() * (candidatos.length - k));
    [candidatos[k], candidatos[x]] = [candidatos[x], candidatos[k]];
  }
  return candidatos;
}

it("sin altos, el torneo sale igual que con el código de antes (los mismos 20, en el mismo orden) y solo mira esos 20", async () => {
  await sembrar({ porActivo: 5 });
  const antes = (await cabezasBarajadas(SETUPS_SEMANAL)).slice(0, SETUPS_SEMANAL);
  expect((await cabezasBarajadas()).slice(0, SETUPS_SEMANAL)).toEqual(antes);   // barajar la lista entera no cambia sus 20 primeros
  const lecturas = contarLecturasR2();
  const r = await pedir("POST", "/api/semanal", { token: (await conApodo()).t, entorno: { SETUPS: lecturas.bucket } });
  expect(r.status).toBe(201);
  expect((await r.json<SesionSemanal>()).setups).toEqual(antes);
  expect([...lecturas.claves].sort()).toEqual(antes.map(claveDespues).sort());
});

it("un activo con la cabeza alta juega en su puesto con su siguiente libre, y la alta queda quemada", async () => {
  const filas = await sembrar({ porActivo: 4 });
  const antes = (await cabezasBarajadas()).slice(0, SETUPS_SEMANAL);
  const i = filas.findIndex((f) => f.id === antes[3]);
  await ponerSpreadAlto([filas[i]]);
  const r = await pedir("GET", "/api/semanal", { token: (await conApodo()).t });
  expect(r.status).toBe(200);
  const { results } = await env.DB.prepare("SELECT setup FROM semanal_setups WHERE semana = ? ORDER BY orden").bind(semana()).all<{ setup: string }>();
  expect(results.map((s) => s.setup)).toEqual(antes.map((s) => (s === filas[i].id ? filas[i + 1].id : s)));
  expect(filas[i + 1].activo).toBe(filas[i].activo);
  expect(await estadoEnReserva(filas[i].id)).toBe("quemado");
  expect(await estadoEnReserva(filas[i + 1].id)).toBe("usado");
});

it("un activo con sus 4 primeros altos sale (quedan quemados) y entra el siguiente de la lista: siguen 20 de activos distintos", async () => {
  const filas = await sembrar({ porActivo: 5 });
  const lista = await cabezasBarajadas();
  const fuera = filas.find((f) => f.id === lista[5])!.activo;
  const suyos = filas.filter((f) => f.activo === fuera);
  await ponerSpreadAlto(suyos.slice(0, 4));
  const { setups } = await (await empezar((await conApodo()).t)).json<SesionSemanal>();
  expect(setups).toEqual([...lista.slice(0, SETUPS_SEMANAL).filter((s) => s !== lista[5]), lista[SETUPS_SEMANAL]]);
  const activos = await env.DB.prepare(`SELECT COUNT(DISTINCT activo) AS n FROM setups WHERE id IN (${setups.map(() => "?").join(", ")})`)
    .bind(...setups).first<{ n: number }>();
  expect(activos!.n).toBe(SETUPS_SEMANAL);
  expect(await Promise.all(suyos.map((f) => estadoEnReserva(f.id)))).toEqual(["quemado", "quemado", "quemado", "quemado", "libre"]);
});

it("con solo 20 activos y uno sin ninguno bueno entre sus 4, no hay torneo (503 sin_semanal) y sus altos quedan quemados", async () => {
  const filas = await sembrar({ activos: SETUPS_SEMANAL, porActivo: 4 });
  const suyos = filas.filter((f) => f.activo === "dia07");
  await ponerSpreadAlto(suyos);
  const r = await pedir("GET", "/api/semanal", { token: (await conApodo()).t });
  expect(r.status).toBe(503);
  expect(await r.json()).toMatchObject({ codigo: "sin_semanal" });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM semanales").first()).toEqual({ n: 0 });
  expect(await quemadosEnReserva()).toEqual(suyos.map((f) => f.id).sort());
});

it("lee como mucho 40: con todo alto, quema lo que leyó y no hay torneo; el siguiente intento sigue desde ahí", async () => {
  const filas = await sembrar({ porActivo: 4 });
  await ponerSpreadAlto(filas);
  const primero = contarLecturasR2();
  expect((await pedir("GET", "/api/semanal", { token: (await conApodo()).t, entorno: { SETUPS: primero.bucket } })).status).toBe(503);
  expect(primero.claves).toHaveLength(40);
  expect(new Set(primero.claves).size).toBe(40);
  expect((await quemadosEnReserva()).map(claveDespues)).toEqual([...primero.claves].sort());
  const segundo = contarLecturasR2();
  expect((await pedir("GET", "/api/semanal", { token: (await conApodo()).t, entorno: { SETUPS: segundo.bucket } })).status).toBe(503);
  expect(segundo.claves.length).toBeGreaterThan(0);
  expect(segundo.claves.filter((c) => primero.claves.includes(c))).toEqual([]);
});

it("la tarea programada también lo prepara sin los altos", async () => {
  const filas = await sembrar({ porActivo: 4 });
  const antes = (await cabezasBarajadas()).slice(0, SETUPS_SEMANAL);
  const i = filas.findIndex((f) => f.id === antes[0]);
  await ponerSpreadAlto([filas[i]]);
  const ahora = Date.now();
  const hay = async () => !!(await env.DB.prepare("SELECT 1 AS si FROM semanales WHERE semana = ?").bind(semana()).first());
  // el torneo va en el mantenimiento, con lo que deje el presupuesto de la pasada: como mucho unas pocas
  for (let k = 0; k < 3 && !(await hay()); k++) await tareaProgramada(env, ahora, async () => new Response(null, { status: 201 }));
  const { results } = await env.DB.prepare("SELECT setup FROM semanal_setups WHERE semana = ? ORDER BY orden").bind(semana()).all<{ setup: string }>();
  expect(results.map((s) => s.setup)).toEqual(antes.map((s) => (s === filas[i].id ? filas[i + 1].id : s)));
  expect(await estadoEnReserva(filas[i].id)).toBe("quemado");
});
