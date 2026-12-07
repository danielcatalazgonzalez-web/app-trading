/**
 * El torneo semanal (spec del hito 9, §7): de lunes a domingo (UTC), 20 setups de nivel 2 iguales para todos, uno por
 * activo, de la reserva del torneo. Contestar no enseña nada hasta el cierre; gana quien suma más R. Por dentro se llama
 * «semanal»: «torneo» ya es el Competitivo.
 */
import {
  PUESTOS_MEDALLA, type PuestoMedalla, SETUPS_SEMANAL, SIN_RESPUESTA, type SetupDespues, aciertoDe, cifraAzar, crearAleatorio, periodoAnterior, periodoDe,
  periodoDeClave, rDe,
} from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json } from "./http";
import { decisionesDeSesion } from "./examenes";
import { bajoLosTopes, errorDeTope } from "./limites";
import { puntuarPendientes } from "./puntuacion";
import type { DatosSetupSesion } from "./setups";
import { conSpreadAlto, exigirResultados } from "./spread";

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

/** Libres de cada activo que mira el torneo, en orden: si los 4 tienen el spread por encima de medio stop, el activo sale. */
const PROFUNDIDAD_SEMANAL = 4;
/** Lecturas de R2 que puede gastar el torneo en mirar el spread de sus elegidos y de sus sustitutos. */
const LECTURAS_SEMANAL = 40;

/**
 * Crea el torneo de una semana si aún no existe: de cada activo, el libre más antiguo de la reserva del torneo (así cada
 * activo se sirve en orden, semana a semana); de ellos, 20 al azar con la semilla de la semana, en ese orden. Ante dos a
 * la vez, `intento` decide quién escribe los setups y gasta la reserva, como en el reto diario. false si no llega.
 *
 * Sin setups con el spread por encima de medio stop (informe del 2026-12-07, punto 1b): se leen los 20; el que pasa se
 * descarta y su activo juega con su siguiente libre; el activo sin ninguno bueno entre sus 4 primeros sale y entra el
 * siguiente de la lista. Los activos van barajados enteros con la misma semilla y el mismo Fisher-Yates de antes, que se
 * paraba en 20: sin descartes sale el mismo torneo. Los descartados (siempre a la cabeza de su cola) se queman, no se
 * vuelven a leer. Como mucho 40 lecturas: si no bastan, o si no quedan 20 activos, se queman los descartados y false.
 */
export async function prepararSemanal(db: D1Database, bucket: R2Bucket, semana: string): Promise<boolean> {
  if (await db.prepare("SELECT 1 FROM semanales WHERE semana = ?").bind(semana).first()) return true;
  const { results } = await db.prepare(
    `SELECT setup, activo FROM (
       SELECT setup, activo, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento, setup) AS n
       FROM reserva_diario WHERE estado = 'libre' AND uso = 'semanal'
     ) WHERE n <= ${PROFUNDIDAD_SEMANAL} ORDER BY activo, n`,
  ).all<{ setup: string; activo: string }>();
  const colas = new Map<string, string[]>();
  for (const r of results) colas.set(r.activo, [...(colas.get(r.activo) ?? []), r.setup]);
  const activos = [...colas.keys()];
  if (activos.length < SETUPS_SEMANAL) return false;
  const azar = crearAleatorio(Math.floor(Date.parse(semana) / 86_400_000));
  for (let k = 0; k < activos.length; k++) {   // Fisher-Yates entero: sus 20 primeros, los mismos que el parcial de antes
    const x = k + Math.floor(azar() * (activos.length - k));
    [activos[k], activos[x]] = [activos[x], activos[k]];
  }
  const posicion = new Map<string, number>();   // por cuál de su cola va cada activo
  const delActivo = (a: string) => colas.get(a)![posicion.get(a) ?? 0];
  const descartados: string[] = [];
  const mirados = new Set<string>();
  let elegidos: string[];
  for (;;) {
    // los 20 primeros activos de la lista a los que aún les queda alguno por mirar, cada uno con el que le toca
    const plazas = activos.filter((a) => (posicion.get(a) ?? 0) < colas.get(a)!.length).slice(0, SETUPS_SEMANAL);
    elegidos = plazas.map(delActivo);
    const porMirar = elegidos.filter((s) => !mirados.has(s));
    if (plazas.length < SETUPS_SEMANAL || mirados.size + porMirar.length > LECTURAS_SEMANAL) {
      if (descartados.length > 0) {
        await db.prepare(`UPDATE reserva_diario SET estado = 'quemado' WHERE estado = 'libre' AND setup IN (${lista(descartados.length)})`)
          .bind(...descartados).run();
      }
      return false;
    }
    const altos = await conSpreadAlto(bucket, porMirar);
    for (const s of porMirar) mirados.add(s);
    if (altos.size === 0) break;
    for (const a of plazas) {
      if (!altos.has(delActivo(a))) continue;
      descartados.push(delActivo(a));
      posicion.set(a, (posicion.get(a) ?? 0) + 1);
    }
  }
  const intento = crypto.randomUUID();
  const gano = "EXISTS (SELECT 1 FROM semanales WHERE semana = ? AND intento = ?)";
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO semanales (semana, intento, creado) VALUES (?, ?, ?)").bind(semana, intento, iso(Date.now())),
    db.prepare(`INSERT INTO semanal_setups (semana, orden, setup) SELECT column1, column2, column3 FROM (VALUES ${elegidos.map(() => "(?, ?, ?)").join(", ")})
                WHERE ${gano}`).bind(...elegidos.flatMap((s, i) => [semana, i, s]), semana, intento),
    db.prepare(`UPDATE reserva_diario SET estado = 'usado' WHERE setup IN (${lista(elegidos.length)}) AND ${gano}`).bind(...elegidos, semana, intento),
    ...(descartados.length > 0
      ? [db.prepare(`UPDATE reserva_diario SET estado = 'quemado' WHERE estado = 'libre' AND setup IN (${lista(descartados.length)}) AND ${gano}`)
        .bind(...descartados, semana, intento)]
      : []),
  ]);
  return true;
}

async function exigirTorneo(env: Env, semana: string): Promise<void> {
  if (!(await prepararSemanal(env.DB, env.SETUPS, semana))) throw sinSemanal();
}

/** GET /api/semanal: el torneo de esta semana, cuánta gente juega, lo tuyo y tu puesto de la semana anterior. Solo registrados. */
export async function verSemanal(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario, "jugar el torneo");
  const s = semanaDe(Date.now());
  await exigirTorneo(env, s.clave);
  const anterior = periodoAnterior("semana", s.clave);
  // los totales, guardados en el torneo (auditoría del 2026-11-04, §3.3.3): una fila, no todos los participantes
  const [cuenta, tuyo, pasada, yo] = await env.DB.batch([
    env.DB.prepare("SELECT participantes, terminados FROM semanales WHERE semana = ?").bind(s.clave),
    env.DB.prepare("SELECT sesion, contestados FROM semanal_participantes WHERE semana = ? AND usuario = ?").bind(s.clave, usuario.id),
    env.DB.prepare(
      `SELECT p.puesto, COALESCE(w.clasificados, 0) AS total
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
  await exigirTorneo(env, s.clave);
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
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const instante = Date.now();
  const ahora = iso(instante);
  const topes = bajoLosTopes(usuario.id, instante);   // dentro del INSERT (auditoría del 2026-11-04, §3.2.5)
  const guardada = await env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${topes.sql} ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, datos.id, setup, datos.nivel, decision, despues.compra.r, despues.venta.r, ahora, ...topes.valores).run();
  if (guardada.meta.changes === 0) {
    if (!await env.DB.prepare("SELECT 1 AS si FROM respuestas WHERE sesion = ? AND setup = ?").bind(datos.id, setup).first()) {
      return errorDeTope(env.DB, usuario.id);
    }
    // repetida: nada del resultado, ni siquiera lo que se guardó
    return json({ error: "Este setup ya está respondido", codigo: "respondido" }, 409);
  }
  const columna = decision === "compra" ? "compras" : decision === "venta" ? "ventas" : "no_operar";
  await env.DB.batch([
    env.DB.prepare("UPDATE semanal_participantes SET contestados = contestados + 1, r_total = r_total + ?, ultima = ? WHERE sesion = ?")
      .bind(rDe(decision, despues.compra.r, despues.venta.r), ahora, datos.id),
    env.DB.prepare(`UPDATE semanal_setups SET r_compra = ?, r_venta = ?, ${columna} = ${columna} + 1 WHERE semana = ? AND setup = ?`)
      .bind(despues.compra.r, despues.venta.r, torneo.semana, setup),
    // cuánta gente juega y cuántos acabaron, sumados aquí: Competir no los cuenta en cada visita (auditoría del
    // 2026-11-04, §3.3.3). Con la primera respuesta de alguien, un participante más; con la 20.ª, uno que acabó.
    env.DB.prepare(`UPDATE semanales SET participantes = participantes + (SELECT contestados = 1 FROM semanal_participantes WHERE sesion = ?1),
                      terminados = terminados + (SELECT contestados = ?2 FROM semanal_participantes WHERE sesion = ?1) WHERE semana = ?3`)
      .bind(datos.id, SETUPS_SEMANAL, torneo.semana),
  ]);
  return json({ ok: true }, 201);
}

/**
 * Participantes que `puntuarSemanal` mira como mucho si no se le dice otra cosa (spec §7.3). La tarea programada pide más y
 * va parando según su presupuesto (cada uno cuesta unas 12 consultas); el resto, en las siguientes o en su propia petición.
 */
export const LOTE_PUNTUAR_SEMANAL = 1;
const CACHE_SEGUNDOS = 300;
const LISTA = 100;

/** Las semanas con torneo ya acabadas y sin cerrar (la actual nunca). */
export async function semanasPorCerrar(db: D1Database, ahora: number): Promise<string[]> {
  const { results } = await db.prepare("SELECT semana FROM semanales WHERE cerrado IS NULL AND semana < ? ORDER BY semana")
    .bind(semanaDe(ahora).clave).all<{ semana: string }>();
  return results.map((r) => r.semana);
}

/**
 * El cierre de una semana (spec §7.3), una vez acabada. Lee las R de los setups que nadie contestó (para el azar y la
 * revisión) y, en un lote: una «sin_respuesta» por cada setup que le falte a quien contestó alguno (partida perdida y
 * decisión fallada, como en el examen); sus sesiones, terminadas (así sus respuestas se revelan y puntúan); los puestos
 * entre los visibles (R redondeadas, y si empatan, quien contestó antes su último); las medallas de los 3 primeros que
 * superan al azar; y, lo último, la cifra del azar y `cerrado`. Todo con la guarda de «aún abierto»: idempotente.
 */
export async function cerrarSemanal(env: Env, semana: string, ahora: number): Promise<boolean> {
  const fin = periodoDeClave("semana", semana).fin;
  if (ahora < fin) return false;
  const torneo = await env.DB.prepare("SELECT cerrado FROM semanales WHERE semana = ?").bind(semana).first<{ cerrado: string | null }>();
  if (!torneo || torneo.cerrado) return false;
  const { results } = await env.DB.prepare("SELECT setup, r_compra, r_venta FROM semanal_setups WHERE semana = ? ORDER BY orden")
    .bind(semana).all<{ setup: string; r_compra: number | null; r_venta: number | null }>();
  const rs = await Promise.all(results.map(async (s) => {
    if (s.r_compra !== null && s.r_venta !== null) return { setup: s.setup, rCompra: s.r_compra, rVenta: s.r_venta, leido: false };
    const d = await exigirResultados(env.SETUPS, s.setup);   // solo la cola: va en la pasada del lunes (revisión final)
    return { setup: s.setup, rCompra: d.compra.r, rVenta: d.venta.r, leido: true };
  }));
  const azar = cifraAzar(rs);
  const abierto = "EXISTS (SELECT 1 FROM semanales WHERE semana = ? AND cerrado IS NULL)";
  const db = env.DB;
  const leidos = rs.filter((r) => r.leido);   // 20 como mucho: en una sola sentencia (61 parámetros)
  const lote = await db.batch([
    // lo que suma cada participante y lo que eligió la gente, desde las respuestas: si una se guardó y no llegó a sumarse,
    // cuenta igual (revisión final)
    db.prepare(
      `UPDATE semanal_participantes SET contestados = x.n, r_total = x.r, ultima = x.ultima FROM (
         SELECT p.id, COUNT(r.id) AS n, MAX(r.creada) AS ultima,
                COALESCE(SUM(CASE r.decision WHEN 'compra' THEN r.r_compra WHEN 'venta' THEN r.r_venta ELSE 0 END), 0) AS r
         FROM semanal_participantes p LEFT JOIN respuestas r ON r.sesion = p.sesion
         WHERE p.semana = ? AND p.sesion IS NOT NULL GROUP BY p.id
       ) AS x WHERE semanal_participantes.id = x.id AND ${abierto}`,
    ).bind(semana, semana),
    db.prepare(
      `UPDATE semanal_setups SET compras = x.compras, ventas = x.ventas, no_operar = x.nada FROM (
         SELECT ss.setup, COUNT(CASE r.decision WHEN 'compra' THEN 1 END) AS compras, COUNT(CASE r.decision WHEN 'venta' THEN 1 END) AS ventas,
                COUNT(CASE r.decision WHEN 'no_operar' THEN 1 END) AS nada
         FROM semanal_setups ss LEFT JOIN semanal_participantes p ON p.semana = ss.semana
           LEFT JOIN respuestas r ON r.sesion = p.sesion AND r.setup = ss.setup
         WHERE ss.semana = ? GROUP BY ss.setup
       ) AS x WHERE semanal_setups.semana = ? AND semanal_setups.setup = x.setup AND ${abierto}`,
    ).bind(semana, semana, semana),
    ...(leidos.length ? [db.prepare(
      `UPDATE semanal_setups SET r_compra = v.column2, r_venta = v.column3 FROM (VALUES ${leidos.map(() => "(?, ?, ?)").join(", ")}) AS v
       WHERE semanal_setups.semana = ? AND semanal_setups.setup = v.column1`,
    ).bind(...leidos.flatMap((r) => [r.setup, r.rCompra, r.rVenta]), semana)] : []),
    db.prepare(
      `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
       SELECT p.usuario, p.sesion, ss.setup, 2, '${SIN_RESPUESTA}', 0, 0, ?
       FROM semanal_participantes p JOIN semanal_setups ss ON ss.semana = p.semana
       WHERE p.semana = ? AND p.contestados > 0 AND p.usuario IS NOT NULL AND ${abierto}
         AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = p.sesion AND r.setup = ss.setup)`,
    ).bind(iso(fin), semana, semana),
    db.prepare(`UPDATE sesiones SET estado = 'terminada', terminada = ?
                WHERE estado = 'en_curso' AND id IN (SELECT sesion FROM semanal_participantes WHERE semana = ?) AND ${abierto}`)
      .bind(iso(fin), semana, semana),
    db.prepare(
      `UPDATE semanal_participantes SET puesto = x.n FROM (
         SELECT p.id, ROW_NUMBER() OVER (ORDER BY ROUND(p.r_total, 2) DESC, p.ultima ASC, p.id ASC) AS n
         FROM semanal_participantes p JOIN usuarios u ON u.id = p.usuario
         WHERE p.semana = ? AND p.contestados > 0 AND u.apodo IS NOT NULL AND u.oculto = 0
       ) AS x WHERE semanal_participantes.id = x.id AND ${abierto}`,
    ).bind(semana, semana),
    db.prepare(
      `INSERT OR IGNORE INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada)
       SELECT p.usuario, 'semanal', p.semana, p.puesto, ROUND(p.r_total, 2),
              (SELECT COUNT(*) FROM semanal_participantes q WHERE q.semana = p.semana AND q.puesto IS NOT NULL), ?
       FROM semanal_participantes p WHERE p.semana = ? AND p.puesto <= ${PUESTOS_MEDALLA} AND ROUND(p.r_total, 2) > ? AND ${abierto}`,
    ).bind(iso(ahora), semana, azar, semana),
    db.prepare("UPDATE semanal_participantes SET puntuado = 1 WHERE semana = ? AND contestados = 0").bind(semana),
    db.prepare(`UPDATE usuarios SET progreso_version = progreso_version + 1
                WHERE id IN (SELECT usuario FROM semanal_participantes WHERE semana = ? AND contestados > 0) AND ${abierto}`).bind(semana, semana),
    // con los puestos ya puestos: cuántos se clasificaron, guardado una vez (auditoría del 2026-11-04, §3.3.3)
    db.prepare(`UPDATE semanales SET azar = ?, cerrado = ?,
                  clasificados = (SELECT COUNT(*) FROM semanal_participantes WHERE semana = ?3 AND puesto IS NOT NULL)
                WHERE semana = ?3 AND cerrado IS NULL`).bind(azar, iso(ahora), semana),
  ]);
  return lote.at(-1)!.meta.changes === 1;
}

/**
 * La puntuación de los torneos cerrados, por tandas (spec §7.3): primero marca de una vez a quien ya no tiene nada
 * pendiente en su sesión (puntuó al entrar en la app); luego, cada participante sin puntuar puntúa lo suyo con
 * `puntuarPendientes`, como un examen cerrado, y queda marcado cuando ya no le queda nada. `otroMas` dice si cabe uno más
 * tras el primero (el presupuesto de la tarea). Devuelve cuántos ha marcado o mirado.
 */
export async function puntuarSemanal(db: D1Database, ahora: number, lote = LOTE_PUNTUAR_SEMANAL, otroMas: () => boolean = () => true): Promise<number> {
  const marcados = await db.prepare(
    `UPDATE semanal_participantes SET puntuado = 1 WHERE puntuado = 0 AND usuario IS NOT NULL
       AND semana IN (SELECT semana FROM semanales WHERE cerrado IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = semanal_participantes.sesion AND r.puntua IS NULL)`,
  ).run();
  const { results } = await db.prepare(
    `SELECT p.id, p.usuario, p.sesion FROM semanal_participantes p JOIN semanales w ON w.semana = p.semana
     WHERE p.puntuado = 0 AND w.cerrado IS NOT NULL AND p.usuario IS NOT NULL ORDER BY p.id LIMIT ?`,
  ).bind(lote).all<{ id: number; usuario: string; sesion: string }>();
  let mirados = 0;
  for (const p of results) {
    if (mirados > 0 && !otroMas()) break;
    await puntuarPendientes(db, { id: p.usuario, anonimo: false }, ahora);
    await db.prepare("UPDATE semanal_participantes SET puntuado = 1 WHERE id = ? AND NOT EXISTS (SELECT 1 FROM respuestas WHERE sesion = ? AND puntua IS NULL)")
      .bind(p.id, p.sesion).run();
    mirados++;
  }
  return marcados.meta.changes + mirados;
}

export interface FilaSemanal { puesto: number; apodo: string | null; cifra: number; medalla: PuestoMedalla | null }
/** Tu revisión, setup a setup en el orden del torneo: lo no contestado va sin decisión, con 0 R y fallado. */
export interface DecisionSemanal { setup: string; decision: string | null; r: number; acierto: boolean | null }
export interface ClasificacionSemanal {
  semana: string; azar: number; total: number;
  filas: FilaSemanal[];   // los 100 primeros visibles; apodo null = «Cuenta borrada»
  tu: { sesion: string; puesto: number | null; cifra: number; contestados: number; buenas: number; puntos: number | null;
        medalla: PuestoMedalla | null; decisiones: DecisionSemanal[] } | null;
  setups: { setup: string; orden: number; compras: number; ventas: number; noOperar: number }[];
  anterior: string | null;   // la semana anterior que tuvo torneo cerrado
}

/** La lista de una semana cerrada: los puestos se fijaron al cerrar; quien se ocultó después no sale y deja su número. */
async function listaSemanal(env: Env, semana: string, azar: number): Promise<Pick<ClasificacionSemanal, "filas" | "total" | "azar">> {
  const clave = new Request(`https://semanal.interno/${semana}`);
  const conCache = env.SIN_CACHE_RANKINGS !== "1";
  if (conCache) {
    const guardada = await caches.default.match(clave);
    if (guardada) return guardada.json();
  }
  const [filas, total] = await env.DB.batch([
    env.DB.prepare(
      `SELECT p.puesto, CASE WHEN p.usuario IS NULL THEN NULL ELSE u.apodo END AS apodo, ROUND(p.r_total, 2) AS cifra, m.puesto AS medalla
       FROM semanal_participantes p LEFT JOIN usuarios u ON u.id = p.usuario
         LEFT JOIN medallas m ON m.tipo = 'semanal' AND m.periodo = p.semana AND m.usuario = p.usuario
       WHERE p.semana = ? AND p.puesto IS NOT NULL AND ((u.apodo IS NOT NULL AND u.oculto = 0) OR p.usuario IS NULL)
       ORDER BY p.puesto LIMIT ${LISTA}`,
    ).bind(semana),
    // los clasificados, guardados al cerrar (auditoría del 2026-11-04, §3.3.3)
    env.DB.prepare("SELECT COALESCE(clasificados, 0) AS n FROM semanales WHERE semana = ?").bind(semana),
  ]);
  const resultado = { azar, filas: filas.results as unknown as FilaSemanal[], total: (total.results[0] as { n: number } | undefined)?.n ?? 0 };
  if (conCache) {
    await caches.default.put(clave, new Response(JSON.stringify(resultado),
      { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SEGUNDOS}` } }));
  }
  return resultado;
}

/**
 * GET /api/semanal/:semana: la clasificación de una semana ya cerrada, tu fila (con tus aciertos y los puntos de rango
 * que te dio) y lo que hizo la gente en cada setup. Antes puntúa lo pendiente: si la tarea aún no te tocó, aquí te toca.
 */
export async function verClasificacion(env: Env, usuario: Usuario, semana: string): Promise<Response> {
  exigirRegistrado(usuario, "ver el torneo");
  try {
    periodoDeClave("semana", semana);
  } catch {
    throw new ErrorHttp(400, "peticion", "Petición no válida");
  }
  const torneo = await env.DB.prepare("SELECT azar, cerrado FROM semanales WHERE semana = ?").bind(semana).first<{ azar: number; cerrado: string | null }>();
  if (!torneo) throw new ErrorHttp(404, "sin_semanal", "Esa semana no hubo torneo");
  if (!torneo.cerrado) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  await puntuarPendientes(env.DB, usuario, Date.now());
  const [lista, propia, setups, anterior] = await Promise.all([
    listaSemanal(env, semana, torneo.azar),
    env.DB.prepare(
      `SELECT p.sesion, p.puesto, ROUND(p.r_total, 2) AS cifra, p.contestados, m.puesto AS medalla,
         (SELECT SUM(puntos) FROM respuestas r WHERE r.sesion = p.sesion) AS puntos,
         (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = p.sesion AND r.puntua IS NULL) AS pendientes
       FROM semanal_participantes p LEFT JOIN medallas m ON m.tipo = 'semanal' AND m.periodo = p.semana AND m.usuario = p.usuario
       WHERE p.semana = ? AND p.usuario = ? AND p.contestados > 0`,
    ).bind(semana, usuario.id).first<{ sesion: string; puesto: number | null; cifra: number; contestados: number; medalla: PuestoMedalla | null;
                                      puntos: number | null; pendientes: number }>(),
    env.DB.prepare("SELECT setup, orden, compras, ventas, no_operar AS noOperar FROM semanal_setups WHERE semana = ? ORDER BY orden")
      .bind(semana).all<ClasificacionSemanal["setups"][number]>(),
    // la semana anterior que tuvo torneo (puede no ser la de justo antes)
    env.DB.prepare("SELECT MAX(semana) AS semana FROM semanales WHERE cerrado IS NOT NULL AND semana < ?").bind(semana).first<{ semana: string | null }>(),
  ]);
  let tu: ClasificacionSemanal["tu"] = null;
  if (propia) {
    const suyas = new Map((await decisionesDeSesion(env.DB, propia.sesion)).map((d) => [d.setup, d]));
    const decisiones: DecisionSemanal[] = setups.results.map(({ setup }) => {
      const d = suyas.get(setup);
      return d ? { setup, decision: d.decision, r: rDe(d.decision, d.rCompra, d.rVenta), acierto: aciertoDe(d) }
        : { setup, decision: null, r: 0, acierto: false };
    });
    tu = { sesion: propia.sesion, puesto: propia.puesto, cifra: propia.cifra, contestados: propia.contestados, medalla: propia.medalla,
           buenas: decisiones.filter((d) => d.acierto === true).length, puntos: propia.pendientes > 0 ? null : propia.puntos ?? 0, decisiones };
  }
  const clasificacion: ClasificacionSemanal = { semana, ...lista, tu, setups: setups.results, anterior: anterior?.semana ?? null };
  return json(clasificacion);
}
