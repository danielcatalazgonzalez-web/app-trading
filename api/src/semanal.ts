/**
 * El torneo semanal (spec del hito 9, §7): de lunes a domingo (UTC), 20 setups de nivel 2 iguales para todos, uno por
 * activo, de la reserva del torneo. Contestar no enseña nada hasta el cierre; gana quien suma más R. Por dentro se llama
 * «semanal»: «torneo» ya es el Competitivo.
 */
import { SETUPS_SEMANAL, type SetupDespues, crearAleatorio, periodoAnterior, periodoDe, periodoDeClave, rDe } from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json } from "./http";
import { comprobarLimites } from "./limites";
import type { DatosSetupSesion } from "./setups";

export interface EstadoSemanal {
  semana: string; cierra: string;
  participantes: number; terminados: number;   // con alguna respuesta / con las 20
  tuyo: { sesion: string; contestados: number } | null;
  anterior: { semana: string; puesto: number | null; total: number } | null;   // la semana anterior, si jugaste y ya cerró
  bloqueo: null | "sin_apodo" | "oculto";
}
export interface SesionSemanal { sesion: string; setups: string[]; respondidos: string[] }

const DECISIONES_NIVEL_2 = ["compra", "venta", "no_operar"];
const iso = (ms: number) => new Date(ms).toISOString();
const lista = (n: number) => Array.from({ length: n }, () => "?").join(", ");

export const semanaDe = (ahora: number) => periodoDe("semana", ahora);
const sinSemanal = () => new ErrorHttp(503, "sin_semanal", "Esta semana no hay torneo: vuelve el lunes");
const cerrado = () => new ErrorHttp(409, "semanal_cerrado", "El torneo de esa semana ya ha cerrado");

/**
 * Crea el torneo de una semana si aún no existe: de cada activo, el libre más antiguo de la reserva del torneo (así cada
 * activo se sirve en orden, semana a semana); de ellos, 20 al azar con la semilla de la semana, en ese orden. Ante dos a
 * la vez, `intento` decide quién escribe los setups y gasta la reserva, como en el reto diario. false si no llega.
 */
export async function prepararSemanal(db: D1Database, semana: string): Promise<boolean> {
  if (await db.prepare("SELECT 1 FROM semanales WHERE semana = ?").bind(semana).first()) return true;
  const { results } = await db.prepare(
    `SELECT setup FROM (
       SELECT setup, activo, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento, setup) AS n
       FROM reserva_diario WHERE estado = 'libre' AND uso = 'semanal'
     ) WHERE n = 1 ORDER BY activo`,
  ).all<{ setup: string }>();
  if (results.length < SETUPS_SEMANAL) return false;
  const azar = crearAleatorio(Math.floor(Date.parse(semana) / 86_400_000));
  const candidatos = results.map((r) => r.setup);
  for (let k = 0; k < SETUPS_SEMANAL; k++) {   // Fisher-Yates parcial: los 20 primeros, en ese orden
    const x = k + Math.floor(azar() * (candidatos.length - k));
    [candidatos[k], candidatos[x]] = [candidatos[x], candidatos[k]];
  }
  const elegidos = candidatos.slice(0, SETUPS_SEMANAL);
  const intento = crypto.randomUUID();
  const gano = "EXISTS (SELECT 1 FROM semanales WHERE semana = ? AND intento = ?)";
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO semanales (semana, intento, creado) VALUES (?, ?, ?)").bind(semana, intento, iso(Date.now())),
    db.prepare(`INSERT INTO semanal_setups (semana, orden, setup) SELECT column1, column2, column3 FROM (VALUES ${elegidos.map(() => "(?, ?, ?)").join(", ")})
                WHERE ${gano}`).bind(...elegidos.flatMap((s, i) => [semana, i, s]), semana, intento),
    db.prepare(`UPDATE reserva_diario SET estado = 'usado' WHERE setup IN (${lista(elegidos.length)}) AND ${gano}`).bind(...elegidos, semana, intento),
  ]);
  return true;
}

async function exigirTorneo(db: D1Database, semana: string): Promise<void> {
  if (!(await prepararSemanal(db, semana))) throw sinSemanal();
}

/** GET /api/semanal: el torneo de esta semana, cuánta gente juega, lo tuyo y tu puesto de la semana anterior. Solo registrados. */
export async function verSemanal(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario, "jugar el torneo");
  const s = semanaDe(Date.now());
  await exigirTorneo(env.DB, s.clave);
  const anterior = periodoAnterior("semana", s.clave);
  const [cuenta, tuyo, pasada, yo] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) FILTER (WHERE contestados > 0) AS participantes, COUNT(*) FILTER (WHERE contestados >= ?) AS terminados
                    FROM semanal_participantes WHERE semana = ?`).bind(SETUPS_SEMANAL, s.clave),
    env.DB.prepare("SELECT sesion, contestados FROM semanal_participantes WHERE semana = ? AND usuario = ?").bind(s.clave, usuario.id),
    env.DB.prepare(
      `SELECT p.puesto, (SELECT COUNT(*) FROM semanal_participantes q WHERE q.semana = p.semana AND q.puesto IS NOT NULL) AS total
       FROM semanal_participantes p JOIN semanales w ON w.semana = p.semana
       WHERE p.semana = ? AND p.usuario = ? AND p.contestados > 0 AND w.cerrado IS NOT NULL`,
    ).bind(anterior, usuario.id),
    env.DB.prepare("SELECT apodo, oculto FROM usuarios WHERE id = ?").bind(usuario.id),
  ]);
  const c = cuenta.results[0] as { participantes: number; terminados: number };
  const t = tuyo.results[0] as { sesion: string; contestados: number } | undefined;
  const p = pasada.results[0] as { puesto: number | null; total: number } | undefined;
  const u = yo.results[0] as { apodo: string | null; oculto: number } | undefined;
  const estado: EstadoSemanal = {
    semana: s.clave, cierra: iso(s.fin), participantes: c.participantes, terminados: c.terminados,
    tuyo: t ? { sesion: t.sesion, contestados: t.contestados } : null,
    anterior: p ? { semana: anterior, puesto: p.puesto, total: p.total } : null,
    bloqueo: !u?.apodo ? "sin_apodo" : u.oculto ? "oculto" : null,
  };
  return json(estado);
}

async function sesionSemanal(db: D1Database, sesion: string): Promise<SesionSemanal> {
  const [setups, respondidos] = await db.batch<{ setup: string }>([
    db.prepare("SELECT setup FROM sesion_setups WHERE sesion = ? ORDER BY orden").bind(sesion),
    db.prepare("SELECT setup FROM respuestas WHERE sesion = ? ORDER BY id").bind(sesion),
  ]);
  return { sesion, setups: setups.results.map((f) => f.setup), respondidos: respondidos.results.map((f) => f.setup) };
}

/**
 * POST /api/semanal: empezar (o seguir) el torneo de la semana. Hace falta apodo y no ocultarse. Abrirlo no inscribe: te
 * inscribe contestar el primero. Idempotente: con dos a la vez, el participante que gana decide la sesión.
 */
export async function empezarSemanal(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario, "jugar el torneo");
  const yo = await env.DB.prepare("SELECT apodo, oculto FROM usuarios WHERE id = ?").bind(usuario.id).first<{ apodo: string | null; oculto: number }>();
  if (!yo?.apodo) throw new ErrorHttp(403, "sin_apodo", "Elige un apodo para jugar el torneo");
  if (yo.oculto) throw new ErrorHttp(403, "oculto", "Deja de ocultarte en los rankings para jugar el torneo");
  const s = semanaDe(Date.now());
  await exigirTorneo(env.DB, s.clave);
  const torneo = await env.DB.prepare("SELECT cerrado FROM semanales WHERE semana = ?").bind(s.clave).first<{ cerrado: string | null }>();
  if (torneo?.cerrado) throw cerrado();
  const suyo = () => env.DB.prepare("SELECT sesion FROM semanal_participantes WHERE semana = ? AND usuario = ?").bind(s.clave, usuario.id)
    .first<{ sesion: string }>();
  const ya = await suyo();
  if (ya) return json(await sesionSemanal(env.DB, ya.sesion), 200);
  const { results } = await env.DB.prepare("SELECT setup FROM semanal_setups WHERE semana = ? ORDER BY orden").bind(s.clave).all<{ setup: string }>();
  const setups = results.map((r) => r.setup);
  const id = crypto.randomUUID();
  const gano = "EXISTS (SELECT 1 FROM semanal_participantes WHERE semana = ? AND usuario = ? AND sesion = ?)";
  const guarda = [s.clave, usuario.id, id];
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO semanal_participantes (semana, usuario, sesion) VALUES (?, ?, ?)").bind(...guarda),
    env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'semanal', 2, ?, ?, ? WHERE ${gano}`)
      .bind(id, usuario.id, JSON.stringify({ semana: s.clave }), iso(Date.now()), setups.length, ...guarda),
    env.DB.prepare(`INSERT INTO sesion_setups (sesion, setup, orden) SELECT ?, column1, column2 FROM (VALUES ${setups.map(() => "(?, ?)").join(", ")})
                    WHERE ${gano}`).bind(id, ...setups.flatMap((x, i) => [x, i]), ...guarda),
  ]);
  const ganada = await suyo();
  return json(await sesionSemanal(env.DB, ganada!.sesion), ganada!.sesion === id ? 201 : 200);
}

/** La semana de una sesión del torneo y si ya cerró (null si la sesión no es de ningún torneo). */
export async function semanalDeSesion(db: D1Database, sesion: string): Promise<{ semana: string; cerrado: string | null } | null> {
  return db.prepare("SELECT w.semana, w.cerrado FROM semanal_participantes p JOIN semanales w ON w.semana = p.semana WHERE p.sesion = ?")
    .bind(sesion).first<{ semana: string; cerrado: string | null }>();
}

/**
 * Una respuesta del torneo (spec §7.1): definitiva y sin nada del resultado. Pasado el fin de su semana no se acepta,
 * aunque la tarea programada aún no la haya cerrado. Suma al participante (contestados, R y cuándo) y al setup (lo que
 * hizo la gente), todo oculto hasta el cierre.
 */
export async function responderSemanal(env: Env, usuario: Usuario, datos: DatosSetupSesion, setup: string, decision: string): Promise<Response> {
  if (!DECISIONES_NIVEL_2.includes(decision)) throw new ErrorHttp(400, "peticion", "Decisión no válida para este nivel");
  const torneo = await semanalDeSesion(env.DB, datos.id);
  if (!torneo || torneo.cerrado || datos.estado === "terminada" || Date.now() >= periodoDeClave("semana", torneo.semana).fin) throw cerrado();
  await comprobarLimites(env.DB, usuario.id);
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const ahora = iso(Date.now());
  const guardada = await env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, datos.id, setup, datos.nivel, decision, despues.compra.r, despues.venta.r, ahora).run();
  // repetida: nada del resultado, ni siquiera lo que se guardó
  if (guardada.meta.changes === 0) return json({ error: "Este setup ya está respondido", codigo: "respondido" }, 409);
  const columna = decision === "compra" ? "compras" : decision === "venta" ? "ventas" : "no_operar";
  await env.DB.batch([
    env.DB.prepare("UPDATE semanal_participantes SET contestados = contestados + 1, r_total = r_total + ?, ultima = ? WHERE sesion = ?")
      .bind(rDe(decision, despues.compra.r, despues.venta.r), ahora, datos.id),
    env.DB.prepare(`UPDATE semanal_setups SET r_compra = ?, r_venta = ?, ${columna} = ${columna} + 1 WHERE semana = ? AND setup = ?`)
      .bind(despues.compra.r, despues.venta.r, torneo.semana, setup),
  ]);
  return json({ ok: true }, 201);
}
