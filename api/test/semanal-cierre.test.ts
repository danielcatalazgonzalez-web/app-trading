import { type DecisionRevelada, SETUPS_SEMANAL, cifraAzar, periodoAnterior, periodoDe, periodoDeClave } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { PRESUPUESTO_PASADA, tareaProgramada } from "../src/avisos";
import type { Env } from "../src/env";
import { cerrarSemanal, puntuarSemanal, type ClasificacionSemanal } from "../src/semanal";
import { TOPE_CONSULTAS, conApodo, contarConsultas, despuesSoloCola, pedir, responder, sembrarSemanal, vaciarTablasRangos } from "./ayudas";

beforeEach(async () => {
  await vaciarTablasRangos();
  await env.DB.prepare("DELETE FROM reserva_diario").run();
});

let base = 700_000;
const SEMANA = periodoDe("semana", Date.now()).clave;
const TRAS_EL_FIN = periodoDeClave("semana", SEMANA).fin + 60_000;
const TEMPORADA = periodoDe("temporada", Date.now()).clave;
interface SesionSemanal { sesion: string; setups: string[] }
type Jugador = Awaited<ReturnType<typeof conApodo>> & SesionSemanal;

/** El torneo de esta semana sembrado, y un jugador que contesta en orden las decisiones dadas (cada «después»: compra +1,2 R, venta −1 R). */
async function preparar(): Promise<void> {
  await sembrarSemanal({ base: (base += 1000) });
}
async function juega(decisiones: string[], o: { oculto?: boolean } = {}): Promise<Jugador> {
  const j = await conApodo(o);
  const s = await (await pedir("POST", "/api/semanal", { token: j.t })).json<SesionSemanal>();
  for (const [i, d] of decisiones.entries()) expect((await responder(j.t, s.sesion, s.setups[i], d)).status).toBe(201);
  return { ...j, ...s };
}
const clasificacion = async (t: string, semana = SEMANA) => pedir("GET", `/api/semanal/${semana}`, { token: t });
const cerrar = () => cerrarSemanal(env, SEMANA, TRAS_EL_FIN);
const cuenta = async (sql: string, ...v: unknown[]) => (await env.DB.prepare(sql).bind(...v).first<{ n: number }>())!.n;

it("al cerrar, cada setup sin contestar cuenta como fallado y las sesiones terminan", async () => {
  await preparar();
  const a = await juega(["compra", "venta"]);
  const b = await juega([]);   // abrió el torneo pero no contestó nada: no está inscrito
  expect(await cerrar()).toBe(true);
  expect(await cuenta("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?", a.sesion)).toBe(SETUPS_SEMANAL);
  expect(await cuenta("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ? AND decision = 'sin_respuesta'", a.sesion)).toBe(SETUPS_SEMANAL - 2);
  expect(await cuenta("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?", b.sesion)).toBe(0);
  expect(await cuenta("SELECT COUNT(*) AS n FROM sesiones WHERE id IN (?, ?) AND estado = 'terminada'", a.sesion, b.sesion)).toBe(2);
  expect(await env.DB.prepare("SELECT puesto, puntuado FROM semanal_participantes WHERE sesion = ?").bind(b.sesion).first()).toEqual({ puesto: null, puntuado: 1 });
});

it("si una respuesta se guardó pero no llegó a sumarse, el cierre cuenta desde las respuestas (revisión final)", async () => {
  await preparar();
  const a = await juega(["compra", "compra"]);   // 2,4 R: por encima del azar
  await juega(["compra"]);                         // 1,2 R
  // como si, tras guardar sus respuestas, hubiera fallado el lote que suma al participante y al setup
  await env.DB.prepare("UPDATE semanal_participantes SET contestados = 0, r_total = 0, ultima = NULL WHERE sesion = ?").bind(a.sesion).run();
  await env.DB.prepare("UPDATE semanal_setups SET compras = 0 WHERE semana = ?").bind(SEMANA).run();
  expect(await cerrar()).toBe(true);
  expect(await env.DB.prepare("SELECT puesto, contestados, ROUND(r_total, 2) AS r FROM semanal_participantes WHERE sesion = ?").bind(a.sesion).first())
    .toEqual({ puesto: 1, contestados: 2, r: 2.4 });
  expect(await cuenta("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ? AND decision = 'sin_respuesta'", a.sesion)).toBe(SETUPS_SEMANAL - 2);
  expect(await env.DB.prepare("SELECT usuario, puesto FROM medallas WHERE periodo = ?").bind(SEMANA).all().then((r) => r.results))
    .toEqual([{ usuario: a.id, puesto: 1 }]);
  expect(await cuenta("SELECT compras AS n FROM semanal_setups WHERE semana = ? AND setup = ?", SEMANA, a.setups[0])).toBe(2);
});

it("la clasificación lleva a la semana anterior que tuvo torneo, y una semana sin torneo lo dice (revisión final)", async () => {
  await preparar();
  const a = await juega(["compra"]);
  const vieja = periodoAnterior("semana", periodoAnterior("semana", SEMANA));   // hace dos semanas, cerrada; la pasada, sin torneo
  await env.DB.prepare("INSERT INTO semanales (semana, intento, creado, azar, cerrado) VALUES (?, 'x', ?, 0.5, ?)")
    .bind(vieja, new Date().toISOString(), new Date().toISOString()).run();
  await cerrar();
  expect((await (await clasificacion(a.t)).json<ClasificacionSemanal>()).anterior).toBe(vieja);
  expect((await (await clasificacion(a.t, vieja)).json<ClasificacionSemanal>()).anterior).toBeNull();
  const sinTorneo = await clasificacion(a.t, periodoAnterior("semana", SEMANA));
  expect(sinTorneo.status).toBe(404);
  expect(await sinTorneo.json()).toMatchObject({ codigo: "sin_semanal" });
});

it("la clasificación ordena por R y, si empatan, va delante quien terminó antes; el azar va aparte, con su cifra", async () => {
  await preparar();
  const a = await juega(["compra", "compra", "compra"]);   // 3,6 R
  const e = await juega(["compra"]);                         // 1,2 R, la primera
  const d = await juega(["compra"]);                         // 1,2 R, después
  const c = await juega(["compra", "venta"]);               // 0,2 R
  await cerrar();
  const r = await (await clasificacion(a.t)).json<ClasificacionSemanal>();
  expect(r.filas.map((f) => [f.puesto, f.apodo, f.cifra])).toEqual([[1, a.apodo, 3.6], [2, e.apodo, 1.2], [3, d.apodo, 1.2], [4, c.apodo, 0.2]]);
  expect(r.azar).toBe(1.33);   // 20 × (1,2 − 1) ÷ 3
  expect(r.total).toBe(4);
});

it("medallas solo para los 3 primeros que superan al azar", async () => {
  await preparar();
  const a = await juega(["compra", "compra", "compra"]);   // 3,6 R
  const b = await juega(["compra", "compra"]);             // 2,4 R
  await juega(["compra", "venta"]);                        // 0,2 R: por debajo del azar (1,33)
  await cerrar();
  const { results } = await env.DB.prepare("SELECT usuario, puesto, cifra, participantes FROM medallas WHERE tipo = 'semanal' AND periodo = ? ORDER BY puesto")
    .bind(SEMANA).all();
  expect(results).toEqual([{ usuario: a.id, puesto: 1, cifra: 3.6, participantes: 3 }, { usuario: b.id, puesto: 2, cifra: 2.4, participantes: 3 }]);
  const r = await (await clasificacion(b.t)).json<ClasificacionSemanal>();
  expect(r.filas.map((f) => f.medalla)).toEqual([1, 2, null]);
  expect(r.tu).toMatchObject({ puesto: 2, medalla: 2 });
});

it("quien se oculta antes del cierre no tiene puesto ni medalla, pero su puntuación sí se mueve", async () => {
  await preparar();
  const h = await juega(["compra", "compra", "compra", "compra"]);   // el mejor
  const a = await juega(["compra", "compra"]);
  await env.DB.prepare("UPDATE usuarios SET oculto = 1 WHERE id = ?").bind(h.id).run();
  await cerrar();
  expect(await env.DB.prepare("SELECT puesto FROM semanal_participantes WHERE sesion = ?").bind(h.sesion).first()).toEqual({ puesto: null });
  expect(await env.DB.prepare("SELECT usuario, puesto FROM medallas WHERE periodo = ?").bind(SEMANA).all().then((r) => r.results))
    .toEqual([{ usuario: a.id, puesto: 1 }]);
  await puntuarSemanal(env.DB, Date.now());
  expect(await env.DB.prepare("SELECT partidas FROM puntuaciones WHERE usuario = ?").bind(h.id).first()).toEqual({ partidas: SETUPS_SEMANAL });
});

// Revisión final: la primera pasada del lunes puede preparar el torneo nuevo, cerrar este y caducar duelos, con 10 ms de
// CPU por pasada en el plan gratuito; las R de un «después» se leen de su cola, sin las velas.
it("al cerrar, las R de lo que nadie contestó salen de la cola del «después» (aquí con unas velas que el JSON entero no admite)", async () => {
  await preparar();
  const a = await juega(["compra"]);
  const nadie = a.setups[1];
  await env.SETUPS.put(`despues/${nadie}.json.gz`, await despuesSoloCola(nadie, { r: 2.5, toca: "objetivo", minutos: 30 }, { r: -1.25, toca: "stop", minutos: 5 }));
  expect(await cerrar()).toBe(true);
  expect(await env.DB.prepare("SELECT r_compra, r_venta FROM semanal_setups WHERE semana = ? AND setup = ?").bind(SEMANA, nadie).first())
    .toEqual({ r_compra: 2.5, r_venta: -1.25 });
  const rs = a.setups.map((s) => (s === nadie ? { rCompra: 2.5, rVenta: -1.25 } : { rCompra: 1.2, rVenta: -1 }));
  expect(await env.DB.prepare("SELECT azar FROM semanales WHERE semana = ?").bind(SEMANA).first()).toEqual({ azar: cifraAzar(rs) });
});

it("el cierre es idempotente", async () => {
  await preparar();
  await juega(["compra", "compra"]);   // 2,4 R: por encima del azar, con medalla
  expect(await cerrar()).toBe(true);
  const respuestas = await cuenta("SELECT COUNT(*) AS n FROM respuestas");
  expect(await cerrar()).toBe(false);
  expect(await cerrarSemanal(env, SEMANA, TRAS_EL_FIN - 120_000)).toBe(false);   // ni antes del fin
  expect(await cuenta("SELECT COUNT(*) AS n FROM respuestas")).toBe(respuestas);
  expect(await cuenta("SELECT COUNT(*) AS n FROM medallas")).toBe(1);
});

it("en cada pasada la tarea puntúa a todos los que caben en su presupuesto, no a uno solo (con 96 pasadas al día, a más de 672 por semana no llegaba)", async () => {
  await preparar();
  for (let i = 0; i < 5; i++) await juega(["compra", "venta"]);
  await cerrar();
  const pasada = async (k: number) => {
    const { db, consultas } = contarConsultas();
    await tareaProgramada({ ...env, DB: db } as unknown as Env, TRAS_EL_FIN + k * 900_000, (async () => new Response(null, { status: 201 })) as typeof fetch);
    expect(consultas()).toBeLessThanOrEqual(PRESUPUESTO_PASADA);
  };
  const puntuados = () => cuenta("SELECT COUNT(*) AS n FROM semanal_participantes WHERE puntuado = 1");
  await pasada(1);   // la primera tras el cierre gasta su presupuesto en lo demás (temporada, avisos)
  const antes = await puntuados();
  await pasada(2);
  expect(await puntuados() - antes).toBeGreaterThanOrEqual(2);
});

it("tras el cierre, el torneo puntúa como el examen, por la tarea en tandas o por la primera petición del usuario, sin puntuar dos veces", async () => {
  await preparar();
  const [a, b, c] = [await juega(["compra"]), await juega(["venta"]), await juega(["no_operar"])];
  // antes del cierre no puntúa nada
  expect(await puntuarSemanal(env.DB, Date.now())).toBe(0);
  await cerrar();
  expect(await puntuarSemanal(env.DB, Date.now(), 2)).toBe(2);
  expect(await env.DB.prepare("SELECT partidas FROM puntuaciones WHERE usuario = ?").bind(a.id).first()).toEqual({ partidas: SETUPS_SEMANAL });
  // la tercera la adelanta su propia petición
  expect((await pedir("GET", "/api/yo/rango", { token: c.t })).status).toBe(200);
  expect(await cuenta("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ? AND puntua = 1", c.sesion)).toBe(SETUPS_SEMANAL);
  expect(await puntuarSemanal(env.DB, Date.now())).toBe(1);   // la tarea solo la marca
  expect(await puntuarSemanal(env.DB, Date.now())).toBe(0);
  for (const j of [a, b, c]) expect(await env.DB.prepare("SELECT partidas FROM puntuaciones WHERE usuario = ?").bind(j.id).first()).toEqual({ partidas: SETUPS_SEMANAL });
  // las «sin_respuesta» son partidas perdidas: quien no contestó 19 baja
  expect((await env.DB.prepare("SELECT puntuacion FROM puntuaciones WHERE usuario = ?").bind(b.id).first<{ puntuacion: number }>())!.puntuacion).toBeLessThan(1500);
});

it("el resultado de cada setup y Progreso se abren al cerrar, y el «después» de un setup del torneo se recorta en el siguiente de su activo", async () => {
  await preparar();
  const a = await juega(["compra", "venta"]);
  expect((await pedir("GET", `/api/sesiones/${a.sesion}/setups/${a.setups[0]}/resultado`, { token: a.t })).status).toBe(404);
  await cerrar();
  const r = await pedir("GET", `/api/sesiones/${a.sesion}/setups/${a.setups[0]}/resultado`, { token: a.t });
  expect(r.status).toBe(200);
  const despues = await r.json<{ compra: { r: number }; venta: { r: number }; velas: Record<string, number[][]> }>();
  expect([despues.compra.r, despues.venta.r]).toEqual([1.2, -1]);
  const ultima = Math.max(...Object.values(despues.velas).flatMap((v) => v.map((x) => x[0])));
  expect(ultima + 300).toBeLessThanOrEqual(12 * 3600);   // el siguiente setup de su activo sale 12 h después
  const progreso = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: a.t })).json<{ decisiones: DecisionRevelada[] }>();
  expect(progreso.decisiones.map((d) => d.decision)).toEqual(["compra", "venta"]);   // sin las «sin_respuesta»
});

it("una temporada nueva por medio: el torneo cerrado puntúa en la nueva, después de guardar y reiniciar la vieja", async () => {
  await preparar();
  const a = await juega(["compra"]);
  const vieja = periodoAnterior("temporada", TEMPORADA);
  await env.DB.prepare(`INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima)
                        VALUES (?, 2200, 60, 0.06, 40, ?, ?, ?, 2250)`).bind(a.id, "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z", vieja).run();
  await cerrar();
  await puntuarSemanal(env.DB, Date.now());
  expect(await env.DB.prepare("SELECT temporada, puntuacion, maxima FROM temporadas_rango WHERE usuario = ?").bind(a.id).first())
    .toEqual({ temporada: vieja, puntuacion: 2200, maxima: 2250 });
  const tras = (await env.DB.prepare("SELECT temporada, partidas, puntuacion FROM puntuaciones WHERE usuario = ?").bind(a.id)
    .first<{ temporada: string; partidas: number; puntuacion: number }>())!;
  expect([tras.temporada, tras.partidas]).toEqual([TEMPORADA, 40 + SETUPS_SEMANAL]);
  expect(tras.puntuacion).toBeLessThan(1900);   // jugó desde 1.850, no desde 2.200
});

it("GET /api/semanal/:semana da los 100 primeros, tu fila con aciertos y puntos, y lo que hizo la gente; sin cerrar, 404", async () => {
  await preparar();
  const a = await juega(["compra", "compra", "venta"]);
  const b = await juega(["no_operar"]);
  expect((await clasificacion(a.t)).status).toBe(404);
  expect((await clasificacion(a.t, "2026-11-03")).status).toBe(400);   // un martes no es la clave de ninguna semana
  await cerrar();
  const r = await (await clasificacion(a.t)).json<ClasificacionSemanal>();
  expect(r.tu).toMatchObject({ sesion: a.sesion, puesto: 1, cifra: 1.4, contestados: 3, buenas: 2, medalla: 1 });
  expect(typeof r.tu!.puntos).toBe("number");   // la propia petición lo puntuó
  // tu revisión, setup a setup en el orden del torneo: lo no contestado, sin decisión y fallado
  expect(r.tu!.decisiones).toHaveLength(SETUPS_SEMANAL);
  expect(r.tu!.decisiones.slice(0, 4)).toEqual([
    { setup: a.setups[0], decision: "compra", r: 1.2, acierto: true }, { setup: a.setups[1], decision: "compra", r: 1.2, acierto: true },
    { setup: a.setups[2], decision: "venta", r: -1, acierto: false }, { setup: a.setups[3], decision: null, r: 0, acierto: false },
  ]);
  expect(r.setups).toHaveLength(SETUPS_SEMANAL);
  expect(r.setups[0]).toMatchObject({ setup: a.setups[0], orden: 0, compras: 1, ventas: 0, noOperar: 1 });
  expect(r.setups[2]).toMatchObject({ compras: 0, ventas: 1, noOperar: 0 });
  expect((await (await clasificacion(b.t)).json<ClasificacionSemanal>()).tu).toMatchObject({ puesto: 2, cifra: 0, buenas: 0, medalla: null });
});

it("borrar la cuenta deja «Cuenta borrada» en los torneos cerrados y se lleva sus medallas", async () => {
  await preparar();
  const a = await juega(["compra", "compra"]);
  const b = await juega(["compra"]);
  await cerrar();
  expect((await pedir("DELETE", "/api/cuenta", { token: a.t })).status).toBe(204);
  const r = await (await clasificacion(b.t)).json<ClasificacionSemanal>();
  expect(r.filas.map((f) => [f.puesto, f.apodo])).toEqual([[1, null], [2, b.apodo]]);
  expect(await cuenta("SELECT COUNT(*) AS n FROM medallas WHERE usuario = ?", a.id)).toBe(0);
});

it("la clasificación y el cierre se quedan por debajo del tope de consultas", async () => {
  await preparar();
  const a = await juega(["compra", "venta", "no_operar"]);
  for (let i = 0; i < 3; i++) await juega(["compra"]);
  const cierre = contarConsultas();
  expect(await cerrarSemanal({ ...env, DB: cierre.db }, SEMANA, TRAS_EL_FIN)).toBe(true);
  expect(cierre.consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  const lectura = contarConsultas();
  expect((await pedir("GET", `/api/semanal/${SEMANA}`, { token: a.t, entorno: { DB: lectura.db } })).status).toBe(200);
  expect(lectura.consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
});
