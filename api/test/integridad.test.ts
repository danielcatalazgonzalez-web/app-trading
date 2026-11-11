/**
 * Integridad del juego (auditoría del 2026-11-04, §3.2.1, §3.2.2 y §3.2.6; anexo, bugs #1 y #2): lo que un modo tiene
 * reservado no se puede mirar antes en otro, y lo que enseña un duelo al cerrar no vuelve a salir donde puntúa. Siguen
 * el arnés de la auditoría (A, B, C y la variante del duelo).
 */
import { SETUPS_DUELO } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { type FilaSetup, RESERVA_COMPETICION } from "../src/catalogo";
import type { FilaDuelo, VistaDuelo } from "../src/duelos";
import { cerrarExamen, type SesionExamen } from "../src/examenes";
import {
  conApodo, fila, moverGrupo, nuevaSesion, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos, sembrarMes, token, vaciarTablasRangos,
} from "./ayudas";

const ZONA = "Europe/Madrid";
let base = 300_000;
const siguienteBase = () => (base += 1000);

/** `n` setups más en el catálogo público, con sus ficheros. */
async function sembrar(n: number, cambios: Partial<FilaSetup> = {}): Promise<string[]> {
  const desde = siguienteBase();
  const filas = Array.from({ length: n }, (_, i) => fila(desde + i, cambios));
  await sembrarCompletos(filas);
  return filas.map((f) => f.id);
}
/** `n` setups más del grupo del examen y del Competitivo, con sus ficheros. */
const sembrarCompeticion = (n: number, cambios: Partial<FilaSetup> = {}) => sembrar(n, { ...cambios, reserva: RESERVA_COMPETICION });
const comunes = (a: string[], b: string[]) => a.filter((x) => b.includes(x));
const setupsDe = async (sesion: string) =>
  (await env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ?").bind(sesion).all<{ setup: string }>()).results.map((f) => f.setup);
const crearDuelo = async (t: string) => (await pedir("POST", "/api/duelos", { token: t })).json<VistaDuelo>();
const verDuelo = async (t: string, codigo: string) => (await pedir("GET", `/api/duelos/${codigo}`, { token: t })).json<VistaDuelo>();

beforeEach(async () => {
  await vaciarTablasRangos();
  await retirarCatalogo();
});

it("el Competitivo no saca los setups de las sesiones de Entrenar abiertas (arnés A)", async () => {
  await sembrarMes({ activo: "intega", base: siguienteBase(), n: 200, dificultad: "dificil" });
  const t = await token();
  const reservados: string[] = [];
  for (let k = 0; k < 2; k++) reservados.push(...(await nuevaSesion(t, { nivel: 1, tamano: 50, filtros: { dificultades: ["dificil"] } })).setups);
  await moverGrupo(0, 1);
  const r = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { modo: "torneo", zona: ZONA } });
  expect(r.status).toBe(201);
  expect(comunes(await setupsDe((await r.json<{ id: string }>()).id), reservados)).toEqual([]);
});

it("el examen no saca los setups de una sesión de Entrenar abierta (arnés C)", async () => {
  const dificiles = await sembrar(30, { dificultad: "dificil" });
  await sembrar(30, { dificultad: "media" });
  const t = await token();
  const e = await nuevaSesion(t, { nivel: 2, tamano: 50, filtros: { dificultades: ["dificil"] } });
  expect([...e.setups].sort()).toEqual([...dificiles].sort());
  await moverGrupo(0, 1);
  const ex = await nuevoExamen(t);
  expect(comunes(ex.setups, e.setups)).toEqual([]);
});

it("el reto libre no saca los setups de una sesión de Entrenar abierta", async () => {
  await sembrarMes({ activo: "integl", base: siguienteBase(), n: 120 });
  const t = await token();
  const e = await nuevaSesion(t, { nivel: 1, tamano: 50, filtros: { activos: ["integl"] } });
  const r = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10000, estilo: "intradia", activos: ["integl"] } });
  expect(r.status).toBe(201);
  expect(comunes(await setupsDe((await r.json<{ id: string }>()).id), e.setups)).toEqual([]);
});

it("el duelo no saca los setups de las sesiones de Entrenar abiertas de quien reta", async () => {
  await sembrar(2 * SETUPS_DUELO);
  const a = await conApodo();
  const e = await nuevaSesion(a.t, { nivel: 2, tamano: SETUPS_DUELO });
  const d = await crearDuelo(a.t);
  expect(comunes(d.tuSesion!.setups, e.setups)).toEqual([]);
});

it("en Entrenar no se puede mirar un setup que está en el Competitivo abierto (arnés A, por una carrera)", async () => {
  await sembrarMes({ activo: "integc", base: siguienteBase(), n: 80, dificultad: "dificil", reserva: RESERVA_COMPETICION });
  await sembrar(5);
  const t = await token();
  const c = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { modo: "torneo", zona: ZONA } });
  expect(c.status).toBe(201);
  const reto = await c.json<{ id: string; setupActual: string }>();
  const e = await nuevaSesion(t, { nivel: 1, tamano: 5, filtros: { dificultades: ["facil"] } });
  expect(e.setups).not.toContain(reto.setupActual);
  // dos creaciones a la vez pueden dejar el mismo setup en las dos sesiones: se simula metiéndolo a mano
  await env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 2)").bind(e.id, reto.setupActual).run();
  const r = await responder(t, e.id, reto.setupActual, "entraria");
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "reservado" });
  expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${reto.setupActual}/antes`, { token: t })).status).toBe(404);
});

it("al aceptar un duelo, lo que el rival tiene en Entrenar queda anulado y no puede contestarlo allí mientras dure (variante)", async () => {
  await sembrar(SETUPS_DUELO);
  const [a, b] = [await conApodo(), await conApodo()];
  const e = await nuevaSesion(b.t, { nivel: 2, tamano: SETUPS_DUELO });   // el rival, antes de aceptar, con los mismos 10
  const va = await crearDuelo(a.t);
  const aceptado = await pedir("POST", `/api/duelos/${va.codigo}/aceptar`, { token: b.t });
  expect(aceptado.status).toBe(200);
  expect(comunes(va.tuSesion!.setups, e.setups)).toHaveLength(SETUPS_DUELO);
  const anulados = JSON.parse((await env.DB.prepare("SELECT anulados FROM duelos WHERE codigo = ?").bind(va.codigo).first<{ anulados: string }>())!.anulados);
  expect([...anulados].sort()).toEqual([...e.setups].sort());
  const x = e.setups[0];
  const r = await responder(b.t, e.id, x, "compra");
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "reservado" });
  expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${x}/antes`, { token: b.t })).status).toBe(404);
});

it("lo que enseña un duelo cerrado no vuelve a salir en el examen (arnés B)", async () => {
  await sembrar(39, { dificultad: "dificil" });
  await sembrar(10, { dificultad: "media" });
  const a = await conApodo();
  const va = await crearDuelo(a.t);
  const [primero] = va.tuSesion!.setups;
  expect((await responder(a.t, va.tuSesion!.sesion, primero, "compra")).status).toBe(201);
  const invitado = await token({ proveedor: "anonymous" });
  expect((await pedir("POST", `/api/duelos/${va.codigo}/aceptar`, { token: invitado })).status).toBe(200);
  await env.DB.prepare("UPDATE duelos SET caduca = ? WHERE codigo = ?").bind(new Date(Date.now() - 1000).toISOString(), va.codigo).run();
  const delInvitado = await verDuelo(invitado, va.codigo);
  expect(delInvitado.estado).toBe("sin_rival");
  // lo apuntado al cerrar no cambia lo que se ve: solo la decisión que se tomó de verdad
  expect(delInvitado.resultado!.setups.filter((s) => s.otro !== null).map((s) => s.setup)).toEqual([primero]);
  expect(delInvitado.resultado!.setups.every((s) => s.tu === null)).toBe(true);
  const lista = await (await pedir("GET", "/api/duelos", { token: a.t })).json<{ duelos: FilaDuelo[] }>();
  expect(lista.duelos.find((d) => d.codigo === va.codigo)).toMatchObject({ tuTerminado: false, otroTerminado: false });
  await moverGrupo(0, 1);
  const ex = await nuevoExamen(a.t);
  expect(comunes(ex.setups, va.tuSesion!.setups)).toEqual([]);
});

it("un duelo cerrado no enseña la R de lo que el jugador tiene en un examen abierto, hasta que lo cierra (variante)", async () => {
  await sembrarCompeticion(30, { dificultad: "dificil" });
  const [a, b] = [await conApodo(), await conApodo()];
  const ex = await nuevoExamen(b.t);   // el rival, con un examen abierto que tiene los 30
  await moverGrupo(1, 0);
  const va = await crearDuelo(a.t);
  const vb = await (await pedir("POST", `/api/duelos/${va.codigo}/aceptar`, { token: b.t })).json<VistaDuelo>();
  expect(comunes(va.tuSesion!.setups, ex.setups)).toHaveLength(SETUPS_DUELO);
  for (const s of vb.tuSesion!.setups) expect((await responder(b.t, vb.tuSesion!.sesion, s, "compra")).status).toBe(201);
  for (const s of va.tuSesion!.setups) expect((await responder(a.t, va.tuSesion!.sesion, s, "venta")).status).toBe(201);
  const deB = await verDuelo(b.t, va.codigo);
  expect(deB.estado).toBe("cerrado");
  expect(deB.resultado!.anulados).toHaveLength(SETUPS_DUELO);
  expect(deB.resultado!.setups.every((s) => s.rCompra === null && s.rVenta === null)).toBe(true);
  expect((await pedir("GET", `/api/sesiones/${vb.tuSesion!.sesion}/setups/${vb.tuSesion!.setups[0]}/resultado`, { token: b.t })).status).toBe(404);
  // quien retó sí las ve: no las tiene en nada abierto
  expect((await verDuelo(a.t, va.codigo)).resultado!.setups.every((s) => typeof s.rCompra === "number")).toBe(true);
  expect((await pedir("POST", `/api/sesiones/${ex.id}/terminar`, { token: b.t })).status).toBe(200);
  expect((await verDuelo(b.t, va.codigo)).resultado!.setups.every((s) => typeof s.rCompra === "number")).toBe(true);
});

it("un setup anulado en el duelo por estar en tu examen abierto sigue puntuando en el examen: en el duelo no viste su R (revisión final)", async () => {
  await sembrarCompeticion(30, { dificultad: "dificil" });
  const [a, b] = [await conApodo(), await conApodo()];
  const ex = await nuevoExamen(b.t);
  await moverGrupo(1, 0);
  const va = await crearDuelo(a.t);
  const vb = await (await pedir("POST", `/api/duelos/${va.codigo}/aceptar`, { token: b.t })).json<VistaDuelo>();
  const [x] = vb.tuSesion!.setups;
  // primero en el duelo y después en el examen: al puntuar, la del duelo va antes
  for (const s of vb.tuSesion!.setups) expect((await responder(b.t, vb.tuSesion!.sesion, s, "compra")).status).toBe(201);
  for (const s of va.tuSesion!.setups) expect((await responder(a.t, va.tuSesion!.sesion, s, "venta")).status).toBe(201);
  expect((await verDuelo(b.t, va.codigo)).estado).toBe("cerrado");
  expect((await responder(b.t, ex.id, x, "compra")).status).toBe(201);
  expect((await pedir("POST", `/api/sesiones/${ex.id}/terminar`, { token: b.t })).status).toBe(200);
  const fila = await env.DB.prepare("SELECT puntua FROM respuestas WHERE sesion = ? AND setup = ?").bind(ex.id, x).first<{ puntua: number }>();
  expect(fila).toEqual({ puntua: 1 });
});

it("el examen solo saca setups del grupo de competición, aunque queden públicos sin ver", async () => {
  const publicos = await sembrar(40, { dificultad: "dificil" });
  const competicion = await sembrarCompeticion(30, { dificultad: "dificil" });
  const ex = await nuevoExamen(await token());
  expect([...ex.setups].sort()).toEqual([...competicion].sort());
  expect(comunes(ex.setups, publicos)).toEqual([]);
});

it("una segunda cuenta no encuentra en Entrenar los setups del examen de la primera, ni con sus mismos filtros", async () => {
  const delExamen = await sembrarCompeticion(30, { activo: "intbus", estrategia: "bollinger", dificultad: "dificil" });
  const publicos = await sembrar(5, { activo: "intbus", estrategia: "bollinger", dificultad: "dificil" });
  const ex = await nuevoExamen(await token());
  expect([...ex.setups].sort()).toEqual([...delExamen].sort());
  const otra = await nuevaSesion(await token(), { nivel: 1, tamano: 50, filtros: { activos: ["intbus"], estrategias: ["bollinger"], dificultades: ["dificil"] } });
  expect([...otra.setups].sort()).toEqual([...publicos].sort());
});

it("el Competitivo solo saca setups del grupo de competición, y Entrenar no los sirve", async () => {
  const competicion = await sembrarMes({ activo: "intcom", base: siguienteBase(), n: 60, dificultad: "dificil", reserva: RESERVA_COMPETICION });
  const publicos = await sembrarMes({ activo: "intpub", base: siguienteBase(), n: 60, dificultad: "dificil" });
  const c = await pedir("POST", "/api/fondeo", { token: await token(), cuerpo: { modo: "torneo", zona: ZONA } });
  expect(c.status).toBe(201);
  const lista = await setupsDe((await c.json<{ id: string }>()).id);
  expect(lista.length).toBeGreaterThanOrEqual(50);
  expect(comunes(lista, competicion.map((f) => f.id))).toHaveLength(lista.length);
  expect(comunes(lista, publicos.map((f) => f.id))).toEqual([]);
  const otra = await nuevaSesion(await token(), { nivel: 1, tamano: 50, filtros: { dificultades: ["dificil"] } });
  expect(comunes(otra.setups, competicion.map((f) => f.id))).toEqual([]);
});

/**
 * 30 setups del grupo de competición con fecha, cada uno de otro activo salvo los de las posiciones `gemelos` (por fecha,
 * de la más antigua a la más reciente). Devuelve sus ids en ese orden; el id no lo sigue: el primero sembrado es el más reciente.
 */
async function examenConFechas(gemelos: number[] = []): Promise<string[]> {
  const inicio = siguienteBase();
  const filas = Array.from({ length: 30 }, (_, i) => fila(inicio + i, {
    reserva: RESERVA_COMPETICION, dificultad: "dificil", activo: gemelos.includes(29 - i) ? "intgem" : `intf${String(i).padStart(2, "0")}`,
    momento: new Date(Date.UTC(2026, 0, 30 - i, 12)).toISOString().replace(/\.\d{3}Z$/, "Z"),
  }));
  await sembrarCompletos(filas);
  return [...filas].reverse().map((f) => f.id);
}

it("el examen va por fecha: un setup posterior nunca sale antes que uno anterior", async () => {
  const porFecha = await examenConFechas();
  const ex = await nuevoExamen(await token());
  expect(ex.setups).toEqual(porFecha);
});

it("un setup sin fecha va el último del examen: su gráfico no puede enseñar cómo acabó uno que aún no se ha contestado", async () => {
  const porFecha = await examenConFechas();
  await env.DB.prepare("UPDATE setups SET momento = NULL WHERE id = ?").bind(porFecha[12]).run();
  const ex = await nuevoExamen(await token());
  expect(ex.setups).toEqual([...porFecha.slice(0, 12), ...porFecha.slice(13), porFecha[12]]);
});

it("el «antes» de un setup no se entrega mientras haya otro anterior del mismo activo sin contestar: enseñaría cómo acabó", async () => {
  const porFecha = await examenConFechas([2, 3]);
  const t = await token();
  const ex = await nuevoExamen(t);
  expect(ex.setups).toEqual(porFecha);
  const antes = (setup: string) => pedir("GET", `/api/sesiones/${ex.id}/setups/${setup}/antes`, { token: t });
  // el primero de los dos sí, y uno posterior de otro activo también: su gráfico no enseña nada de lo pendiente
  expect((await antes(ex.setups[2])).status).toBe(200);
  expect((await antes(ex.setups[4])).status).toBe(200);
  const r = await antes(ex.setups[3]);
  expect(r.status).toBe(403);
  expect(await r.json()).toMatchObject({ codigo: "espera_anterior" });
  expect((await responder(t, ex.id, ex.setups[2], "compra")).status).toBe(201);
  expect((await antes(ex.setups[3])).status).toBe(200);
});

it("si las dos últimas respuestas del examen llegan a la vez, el examen se cierra igual (§3.2.6)", async () => {
  await sembrarCompeticion(30, { dificultad: "dificil" });
  const t = await token();
  const ex = await nuevoExamen(t);
  for (const s of ex.setups.slice(0, 28)) expect((await responder(t, ex.id, s, "compra")).status).toBe(201);
  const rs = await Promise.all(ex.setups.slice(28).map((s) => responder(t, ex.id, s, "venta")));
  expect(rs.map((r) => r.status)).toEqual([201, 201]);
  expect(await env.DB.prepare("SELECT estado FROM sesiones WHERE id = ?").bind(ex.id).first()).toEqual({ estado: "terminada" });
});

it("una respuesta que entra mientras se cierra el examen sale en su veredicto: no puntúa a escondidas", async () => {
  await sembrarCompeticion(30, { dificultad: "dificil" });
  const t = await token();
  const ex = await nuevoExamen(t);
  for (const s of ex.setups.slice(0, 10)) expect((await responder(t, ex.id, s, "compra")).status).toBe(201);
  const sesion = await env.DB.prepare("SELECT id, usuario, nivel, tamano, estado, revision FROM sesiones WHERE id = ?").bind(ex.id).first<SesionExamen>();
  // la respuesta 11 (otra pestaña, otro dispositivo) llega entre que el cierre lee las respondidas y lo guarda
  let colada = false;
  const db = new Proxy(env.DB, {
    get(o, p) {
      const v = Reflect.get(o, p);
      if (p !== "batch") return typeof v === "function" ? v.bind(o) : v;
      return async (sentencias: D1PreparedStatement[]) => {
        if (!colada) {
          colada = true;
          expect((await responder(t, ex.id, ex.setups[10], "venta")).status).toBe(201);
        }
        return o.batch(sentencias);
      };
    },
  });
  const revision = await cerrarExamen(db, sesion!);
  expect(colada).toBe(true);
  expect(revision.respondidas).toBe(11);
  const guardada = await env.DB.prepare("SELECT estado, revision FROM sesiones WHERE id = ?").bind(ex.id).first<{ estado: string; revision: string }>();
  expect(guardada!.estado).toBe("terminada");
  expect(JSON.parse(guardada!.revision)).toEqual(revision);
  expect(revision.setups.find((s) => s.setup === ex.setups[10])).toMatchObject({ decision: "venta" });
  // y las 19 que faltaban quedan apuntadas como sin respuesta: ni una más ni una menos
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ? AND decision = 'sin_respuesta'").bind(ex.id).first()).toEqual({ n: 19 });
});
