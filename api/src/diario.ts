/**
 * El reto diario (spec del hito 6, §4, §5 y §7): el mismo reto de 5 setups para todos en cada fecha, sacado de la
 * reserva por orden cronológico; una sesión por usuario y fecha; nada revelado hasta responder el 5.º; y, al
 * completarlo, los resultados con lo que hicieron los demás, la racha y el texto de la tarjeta.
 */
import {
  type CandidatoDiario, type Casilla, PROFUNDIDAD_DIARIO, SETUPS_DIARIO, type SetupDespues, casillaDe, elegirDiario, fechaUtc,
  fechasValidas, numeroReto, racha, rMostrada, rTotalDiario, recortarVelas, recorteDespues, sumarDias, textoTarjeta,
} from "@app/nucleo";
import { z } from "zod";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { COLUMNAS_DECISION, type FilaDecision, aDecision, decisionesDeSesion } from "./examenes";
import type { ResultadoReto } from "./fondeo-jugar";
import { ErrorHttp, json, leerJson } from "./http";
import { bajoLosTopes, errorDeTope } from "./limites";
import { puntuarPendientes } from "./puntuacion";
import type { DatosSetupSesion } from "./setups";
import { conSpreadAlto } from "./spread";

export interface EstadoDiario { fecha: string; numero: number; setups: string[]; sesion: string | null; respondidos: number;
  completado: boolean; racha: number; rachaMaxima: number }
export interface FilaResultadoDiario { setup: string; decision: string; casilla: Casilla; r: number; entraron: number; jugadores: number }
export interface ResultadoDiario { fecha: string; numero: number; sesion: string; setups: FilaResultadoDiario[]; casillas: Casilla[];
  rTotal: number; racha: number; rachaMaxima: number; texto: string }
export interface FilaHistorialDiario { fecha: string; numero: number; casillas: Casilla[]; rTotal: number }

export const PAGINA_DIARIOS = 20;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DECISIONES_DIARIO = ["entraria", "no_entraria", "dudo"];

const fueraDeVentana = () => new ErrorHttp(400, "fecha_fuera", "Ese reto no se puede jugar ahora");

/** Una fecha jugable: con formato, no anterior al primer reto y entre ayer y mañana (UTC del servidor). */
function fechaJugable(fecha: unknown, env: Env): string {
  if (typeof fecha !== "string" || !FECHA.test(fecha) || fecha < env.DIARIO_INICIO || !fechasValidas(Date.now()).includes(fecha)) {
    throw fueraDeVentana();
  }
  return fecha;
}

/** Lecturas de R2 que puede gastar un reto en mirar el spread de los elegidos y de sus sustitutos. */
const LECTURAS_RETO = 15;

/**
 * Crea el reto de una fecha, si lo gana esta petición: el `intento` decide quién escribe los setups y gasta la cola,
 * así dos a la vez no la gastan dos veces. false si lo creó otra; null si la reserva no llega.
 *
 * Sin setups con el spread por encima de medio stop (informe del 2026-12-07, punto 1b): se eligen los 5, se lee el
 * spread de los que aún no se miraron y, si alguno pasa, se descarta y se elige otra vez sin él. Los descartados se
 * queman con los que quema el elector: nunca salen, así que quemarlos fuera de orden no deja ver el futuro de nadie, y
 * no se vuelven a leer. Como mucho 15 lecturas: si no bastan, o si sin ellos la reserva no llega, se queman los
 * descartados y null, y la siguiente pasada o petición sigue desde ahí.
 */
async function crearReto(db: D1Database, bucket: R2Bucket, fecha: string, inicio: string): Promise<boolean | null> {
  const { results } = await db.prepare(
    `SELECT r.setup, r.activo, r.momento, s.dificultad FROM (
       SELECT setup, activo, momento, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento, setup) AS n
       FROM reserva_diario WHERE estado = 'libre' AND uso = 'diario'   -- los del torneo semanal no (spec del hito 9, §7.4)
     ) r JOIN setups s ON s.id = r.setup
     WHERE r.n <= ${PROFUNDIDAD_DIARIO} ORDER BY r.activo, r.momento, r.setup`,
  ).all<CandidatoDiario>();
  const colas: Record<string, CandidatoDiario[]> = {};
  for (const c of results) (colas[c.activo] ??= []).push(c);
  const lista = (ids: string[]) => ids.map(() => "?").join(", ");
  const descartados = new Set<string>();
  const mirados = new Set<string>();
  let eleccion: ReturnType<typeof elegirDiario>;
  for (;;) {
    // las colas sin los descartados, con todos sus activos (aunque se queden vacías): así el elector los baraja igual
    const sinDescartados = Object.fromEntries(Object.entries(colas).map(([a, cola]) => [a, cola.filter((c) => !descartados.has(c.setup))]));
    eleccion = elegirDiario(sinDescartados, fecha);
    const porMirar = eleccion?.setups.filter((s) => !mirados.has(s)) ?? [];
    if (!eleccion || mirados.size + porMirar.length > LECTURAS_RETO) {
      if (descartados.size > 0) {
        await db.prepare(`UPDATE reserva_diario SET estado = 'quemado' WHERE estado = 'libre' AND setup IN (${lista([...descartados])})`)
          .bind(...descartados).run();
      }
      return null;
    }
    const altos = await conSpreadAlto(bucket, porMirar);
    for (const s of porMirar) mirados.add(s);
    if (altos.size === 0) break;
    for (const s of altos) descartados.add(s);
  }
  const quemados = [...eleccion.quemados, ...descartados];
  const intento = crypto.randomUUID();
  const gano = "EXISTS (SELECT 1 FROM retos_diarios WHERE fecha = ? AND intento = ?)";
  const sentencias = [
    db.prepare("INSERT OR IGNORE INTO retos_diarios (fecha, numero, intento, creado) VALUES (?, ?, ?, ?)")
      .bind(fecha, numeroReto(fecha, inicio), intento, new Date().toISOString()),
    ...eleccion.setups.map((setup, orden) => db.prepare(`INSERT INTO retos_diarios_setups (fecha, orden, setup) SELECT ?, ?, ? WHERE ${gano}`)
      .bind(fecha, orden, setup, fecha, intento)),
    db.prepare(`UPDATE reserva_diario SET estado = 'usado' WHERE setup IN (${lista(eleccion.setups)}) AND ${gano}`)
      .bind(...eleccion.setups, fecha, intento),
  ];
  if (quemados.length > 0) {
    sentencias.push(db.prepare(`UPDATE reserva_diario SET estado = 'quemado' WHERE estado = 'libre' AND setup IN (${lista(quemados)}) AND ${gano}`)
      .bind(...quemados, fecha, intento));
  }
  const [alta] = await db.batch(sentencias);
  return alta.meta.changes === 1;
}

/**
 * Crea, en orden, los retos que falten hasta `fecha`: desde el día siguiente al último creado, pero nunca antes de
 * ayer (los que ya salieron de la ventana nadie puede jugarlos) ni del primero. Devuelve cuántos creó esta llamada.
 * `bucket`: el R2 de los setups, para mirar el spread de los elegidos.
 */
export async function prepararHasta(db: D1Database, bucket: R2Bucket, fecha: string, inicio: string, ahora = Date.now(),
                                    maximo = Infinity): Promise<number> {
  const ultima = await db.prepare("SELECT MAX(fecha) AS fecha FROM retos_diarios").first<{ fecha: string | null }>();
  const desde = [ultima?.fecha ? sumarDias(ultima.fecha, 1) : inicio, sumarDias(fechaUtc(ahora), -1), inicio].sort().at(-1)!;
  let creados = 0;
  // `maximo`: la tarea programada prepara unos pocos por pasada (auditoría del 2026-11-04, §3.3.4)
  for (let d = desde; d <= fecha && creados < maximo; d = sumarDias(d, 1)) {
    const creado = await crearReto(db, bucket, d, inicio);
    if (creado === null) break;   // reserva agotada o sin lecturas del spread: la siguiente pasada o petición sigue
    if (creado) creados++;
  }
  return creados;
}

async function retoDe(db: D1Database, fecha: string): Promise<{ numero: number; setups: string[] }> {
  const { results } = await db.prepare(
    "SELECT rd.numero, rds.setup FROM retos_diarios rd JOIN retos_diarios_setups rds ON rds.fecha = rd.fecha WHERE rd.fecha = ? ORDER BY rds.orden",
  ).bind(fecha).all<{ numero: number; setup: string }>();
  if (results.length < SETUPS_DIARIO) throw new ErrorHttp(503, "sin_reto", "Hoy no hay reto: vuelve mañana");
  return { numero: results[0].numero, setups: results.map((r) => r.setup) };
}

/** La racha de un usuario: de las fechas con el reto completado (no se guarda ningún contador). */
export async function rachaDe(db: D1Database, usuarioId: string, hoy: string): Promise<{ actual: number; maxima: number }> {
  const { results } = await db.prepare("SELECT fecha FROM diarios_jugados WHERE usuario = ? AND completado IS NOT NULL")
    .bind(usuarioId).all<{ fecha: string }>();
  return racha(results.map((r) => r.fecha), hoy);
}

async function jugadoDe(db: D1Database, usuarioId: string, fecha: string) {
  return db.prepare(
    `SELECT dj.sesion, dj.completado, (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = dj.sesion) AS respondidos
     FROM diarios_jugados dj WHERE dj.usuario = ? AND dj.fecha = ?`,
  ).bind(usuarioId, fecha).first<{ sesion: string; completado: string | null; respondidos: number }>();
}

/** GET /api/diario?fecha=: el reto de esa fecha y cómo lo lleva el usuario; nada de fechas reales, activos ni resultados. */
export async function verDiario(env: Env, usuario: Usuario, fecha: string | null): Promise<Response> {
  const f = fechaJugable(fecha, env);
  await prepararHasta(env.DB, env.SETUPS, f, env.DIARIO_INICIO);
  const reto = await retoDe(env.DB, f);
  const jugado = await jugadoDe(env.DB, usuario.id, f);
  const { actual, maxima } = await rachaDe(env.DB, usuario.id, f);
  const estado: EstadoDiario = { fecha: f, numero: reto.numero, setups: reto.setups, sesion: jugado?.sesion ?? null,
    respondidos: jugado?.respondidos ?? 0, completado: !!jugado?.completado, racha: actual, rachaMaxima: maxima };
  return json(estado);
}

const PeticionEmpezar = z.strictObject({ fecha: z.string().max(10) });

/**
 * POST /api/diario {fecha}: la sesión del usuario para esa fecha (la crea o devuelve la que ya tenía). No se puede
 * empezar una fecha anterior a otra ya empezada: los gráficos del reto posterior enseñarían cómo acaban los setups del
 * mismo activo de este (409 fecha_pasada).
 */
export async function empezarDiario(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionEmpezar.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const f = fechaJugable(datos.data.fecha, env);
  const posterior = await env.DB.prepare("SELECT 1 AS si FROM diarios_jugados WHERE usuario = ? AND fecha > ?").bind(usuario.id, f).first();
  if (posterior) throw new ErrorHttp(409, "fecha_pasada", "Ya has empezado un reto posterior");
  await prepararHasta(env.DB, env.SETUPS, f, env.DIARIO_INICIO);
  const reto = await retoDe(env.DB, f);
  const previa = await jugadoDe(env.DB, usuario.id, f);
  if (previa) return json({ sesion: previa.sesion, setups: reto.setups });
  // La sesión, sus setups y su fila de lo jugado, en un lote: ante dos peticiones a la vez, la segunda no crea nada.
  const id = crypto.randomUUID();
  const libre = "NOT EXISTS (SELECT 1 FROM diarios_jugados WHERE usuario = ? AND fecha = ?)";
  const creada = "EXISTS (SELECT 1 FROM sesiones WHERE id = ?)";
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'diario', 1, ?, ?, ? WHERE ${libre}`)
      .bind(id, usuario.id, JSON.stringify({ fecha: f }), new Date().toISOString(), SETUPS_DIARIO, usuario.id, f),
    ...reto.setups.map((setup, orden) => env.DB.prepare(`INSERT INTO sesion_setups (sesion, setup, orden) SELECT ?, ?, ? WHERE ${creada}`)
      .bind(id, setup, orden, id)),
    env.DB.prepare(`INSERT OR IGNORE INTO diarios_jugados (usuario, fecha, sesion) SELECT ?, ?, ? WHERE ${creada}`).bind(usuario.id, f, id, id),
  ]);
  const jugado = await jugadoDe(env.DB, usuario.id, f);
  return json({ sesion: jugado!.sesion, setups: reto.setups }, jugado!.sesion === id ? 201 : 200);
}

/**
 * Una respuesta del reto: solo se confirma, como en el examen (sin límite del invitado: el reto queda fuera de sus
 * 20). No vale en un reto anterior a otro ya empezado (los gráficos del posterior enseñan cómo acaban sus setups del
 * mismo activo). La 5.ª cierra la sesión, apunta el reto como completado y sube la versión del progreso, en un lote;
 * después puntúan las 5 y su R suma a la semana del reto (spec del hito 8, §4.2 y §5.2).
 */
export async function responderDiario(env: Env, usuario: Usuario, datos: DatosSetupSesion, setup: string, decision: string): Promise<Response> {
  if (!DECISIONES_DIARIO.includes(decision)) throw new ErrorHttp(400, "peticion", "Decisión no válida para el reto diario");
  const jugado = await env.DB.prepare(
    `SELECT dj.fecha, EXISTS (SELECT 1 FROM diarios_jugados p WHERE p.usuario = dj.usuario AND p.fecha > dj.fecha) AS posterior
     FROM diarios_jugados dj WHERE dj.sesion = ? AND dj.usuario = ?`,
  ).bind(datos.id, usuario.id).first<{ fecha: string; posterior: number }>();
  if (!jugado || !fechasValidas(Date.now()).includes(jugado.fecha)) {
    throw new ErrorHttp(409, "fecha_fuera", "Ese reto ya no se puede jugar");
  }
  if (jugado.posterior) throw new ErrorHttp(409, "fecha_pasada", "Ya has empezado un reto posterior");
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const topes = bajoLosTopes(usuario.id, Date.now());   // dentro del INSERT (auditoría del 2026-11-04, §3.2.5)
  const guardada = await env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     SELECT ?, ?, ?, 1, ?, ?, ?, ? WHERE ${topes.sql} ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, datos.id, setup, decision, despues.compra.r, despues.venta.r, new Date().toISOString(), ...topes.valores).run();
  if (guardada.meta.changes === 0) {
    if (!await env.DB.prepare("SELECT 1 AS si FROM respuestas WHERE sesion = ? AND setup = ?").bind(datos.id, setup).first()) {
      return errorDeTope(env.DB, usuario.id);
    }
    return json({ error: "Este setup ya está respondido", codigo: "respondido" }, 409);
  }
  // lo que hicieron todos en ese setup, sumado aquí: el resultado no cuenta las respuestas de todos (auditoría del
  // 2026-11-04, §3.3.3)
  const [, contadas] = await env.DB.batch<{ n: number }>([
    env.DB.prepare("UPDATE retos_diarios_setups SET jugadores = jugadores + 1, entraron = entraron + ? WHERE setup = ?")
      .bind(decision === "entraria" ? 1 : 0, setup),
    env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(datos.id),
  ]);
  if ((contadas.results[0]?.n ?? 0) < datos.total) return json({ ok: true }, 201);
  // con la 5.ª (contada tras guardar: dos a la vez no se quedan sin cerrar); la versión sube solo si esta lo cerró
  const instante = Date.now();
  const ahora = new Date(instante).toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE sesiones SET estado = 'terminada', terminada = ?, completa = 1 WHERE id = ? AND estado = 'en_curso'").bind(ahora, datos.id),
    env.DB.prepare("UPDATE diarios_jugados SET completado = ? WHERE usuario = ? AND fecha = ? AND completado IS NULL").bind(ahora, usuario.id, jugado.fecha),
    env.DB.prepare("UPDATE usuarios SET progreso_version = progreso_version + 1 WHERE id = ? AND EXISTS (SELECT 1 FROM sesiones WHERE id = ? AND terminada = ?)")
      .bind(usuario.id, datos.id, ahora),
  ]);
  // ya revelado: el reto no puntúa (spec del 2026-10-29, §4.5); las 5 quedan en «no puntúa» (solo el registrado)
  await puntuarPendientes(env.DB, usuario, instante);
  return json({ ok: true, completado: true }, 201);
}

/** Lo que hicieron todos en esos setups del reto: cuántos respondieron y cuántos entraron (sumados al responder). */
async function estadisticas(db: D1Database, setups: string[]): Promise<Map<string, { entraron: number; jugadores: number }>> {
  const { results } = await db.prepare(
    `SELECT setup, jugadores, entraron FROM retos_diarios_setups WHERE setup IN (${setups.map(() => "?").join(", ")})`,
  ).bind(...setups).all<{ setup: string; jugadores: number; entraron: number }>();
  return new Map(results.map((r) => [r.setup, { entraron: r.entraron, jugadores: r.jugadores }]));
}

/** GET /api/diario/:fecha/resultado: solo con el reto completado. */
export async function resultadoDiario(env: Env, usuario: Usuario, fecha: string): Promise<Response> {
  const jugado = FECHA.test(fecha) ? await jugadoDe(env.DB, usuario.id, fecha) : null;
  if (!jugado?.completado) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const reto = await retoDe(env.DB, fecha);
  const porSetup = new Map((await decisionesDeSesion(env.DB, jugado.sesion)).map((d) => [d.setup, d]));
  const ds = reto.setups.map((s) => porSetup.get(s)!);
  const demas = await estadisticas(env.DB, reto.setups);
  const filas: FilaResultadoDiario[] = ds.map((d) => ({ setup: d.setup, decision: d.decision, casilla: casillaDe(d), r: rMostrada(d) ?? 0,
    ...(demas.get(d.setup) ?? { entraron: 0, jugadores: 0 }) }));
  // la racha, a la fecha del reto si aún se puede jugar; si es de otro día (desde el historial), a la de hoy
  const ahora = Date.now();
  const { actual, maxima } = await rachaDe(env.DB, usuario.id, fechasValidas(ahora).includes(fecha) ? fecha : fechaUtc(ahora));
  const casillas = filas.map((f) => f.casilla);
  const rTotal = rTotalDiario(ds);
  const resultado: ResultadoDiario = { fecha, numero: reto.numero, sesion: jugado.sesion, setups: filas, casillas, rTotal,
    racha: actual, rachaMaxima: maxima, texto: textoTarjeta({ numero: reto.numero, casillas, rTotal, enlace: env.ORIGEN_APP }) };
  return json(resultado);
}

/** Los retos completados de un usuario, del más reciente al más antiguo, de 20 en 20 (los anteriores a `antes`, si se da). */
export async function filasHistorialDiario(db: D1Database, usuarioId: string, antes: string | null): Promise<FilaHistorialDiario[]> {
  const { results: jugados } = await db.prepare(
    `SELECT dj.fecha, dj.sesion, rd.numero FROM diarios_jugados dj JOIN retos_diarios rd ON rd.fecha = dj.fecha
     WHERE dj.usuario = ?1 AND dj.completado IS NOT NULL AND (?2 IS NULL OR dj.fecha < ?2) ORDER BY dj.fecha DESC LIMIT ${PAGINA_DIARIOS}`,
  ).bind(usuarioId, antes).all<{ fecha: string; sesion: string; numero: number }>();
  if (jugados.length === 0) return [];
  const { results } = await db.prepare(
    `SELECT r.sesion AS sesion_diario, ${COLUMNAS_DECISION} FROM respuestas r JOIN setups st ON st.id = r.setup
     JOIN retos_diarios_setups rds ON rds.setup = r.setup
     WHERE r.sesion IN (${jugados.map(() => "?").join(", ")}) ORDER BY rds.orden`,
  ).bind(...jugados.map((j) => j.sesion)).all<FilaDecision & { sesion_diario: string }>();
  return jugados.map((j) => {
    const ds = results.filter((r) => r.sesion_diario === j.sesion).map(aDecision);
    return { fecha: j.fecha, numero: j.numero, casillas: ds.map(casillaDe), rTotal: rTotalDiario(ds) };
  });
}

/** GET /api/diarios?antes=: los retos completados, del más reciente al más antiguo, de 20 en 20. */
export async function historialDiarios(env: Env, usuario: Usuario, antes: string | null): Promise<Response> {
  if (antes !== null && !FECHA.test(antes)) throw new ErrorHttp(400, "peticion", "Petición no válida");
  return json(await filasHistorialDiario(env.DB, usuario.id, antes));
}

/**
 * El «después» entero de un setup de la reserva, con las velas recortadas en el siguiente setup del mismo activo de la
 * cola (sea cual sea su estado o su uso, reto o torneo semanal): así no enseña el principio de uno que aún no ha salido
 * (spec del hito 6, §5.5, y del hito 9, §7.4).
 */
export async function despuesDeReserva(env: Env, setup: string): Promise<SetupDespues> {
  const propio = await env.DB.prepare("SELECT activo, momento FROM reserva_diario WHERE setup = ?").bind(setup).first<{ activo: string; momento: string }>();
  const siguiente = propio
    ? await env.DB.prepare("SELECT momento FROM reserva_diario WHERE activo = ? AND momento > ? ORDER BY momento LIMIT 1")
      .bind(propio.activo, propio.momento).first<{ momento: string }>()
    : null;
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const limite = propio ? recorteDespues(propio, siguiente ?? null) : null;
  return { ...despues, velas: recortarVelas(despues.velas, limite) };
}

/** El «después» de un setup del reto, solo con el lado de la estrategia y recortado como el de la reserva. */
export async function despuesDeDiario(env: Env, setup: string, direccion: "compra" | "venta"): Promise<ResultadoReto> {
  const despues = await despuesDeReserva(env, setup);
  return { v: 1, id: setup, velas: despues.velas, direccion, resultado: despues[direccion] };
}
