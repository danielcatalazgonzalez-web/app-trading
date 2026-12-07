/**
 * Duelos por enlace (spec del hito 9, §8): un registrado con apodo reta con 10 setups de nivel 2 que no ha visto; el
 * primero que abre el enlace y lo acepta es el rival, aunque sea un invitado (y no le gasta sus setups de prueba). Nadie
 * ve nada hasta que terminan los dos o caduca a las 48 horas; gana quien suma más R, y el azar sale en la tabla. No
 * cuentan para el rango.
 */
import { HORAS_DUELO, MAX_DUELOS_ABIERTOS, SETUPS_DUELO, SIN_RESPUESTA, type SetupDespues, cifraAzar, rDe } from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { elegirNoVistos } from "./examenes";
import { ErrorHttp, json } from "./http";
import { bajoLosTopes, errorDeTope } from "./limites";
import { avisarUsuarios } from "./push";
import { reservadosEnOtras, sentenciasSesionSetups, setupsReservados } from "./sesiones";
import type { DatosSetupSesion } from "./setups";
import { exigirResultados } from "./spread";

export type EstadoDuelo = "abierto" | "cerrado" | "sin_rival" | "vacio";
export type Ganador = "tu" | "otro" | "empate" | null;
/** Quién es el otro: su apodo (null si no tiene) y si es un invitado. Null del todo: nadie aún, o una cuenta borrada. */
export interface Jugador { apodo: string | null; invitado: boolean }
export interface VistaDuelo {
  codigo: string; retador: Jugador | null; rival: Jugador | null; caduca: string; estado: EstadoDuelo;
  rol: "retador" | "rival" | null; puedesAceptar: boolean;
  tuSesion: { sesion: string; setups: string[]; respondidos: string[] } | null;
  otroTerminado: boolean;
  resultado: null | {
    tu: number; otro: number | null; azar: number; ganador: Ganador; anulados: string[];
    /** R null: ese setup lo tienes aún por jugar en un examen, un reto u otro duelo, y no se enseña hasta que lo cierres. */
    setups: { setup: string; tu: string | null; otro: string | null; rCompra: number | null; rVenta: number | null }[];
  };
}
export interface FilaDuelo {
  codigo: string; otro: Jugador | null; rol: "retador" | "rival"; estado: EstadoDuelo; caduca: string;
  tuTerminado: boolean; otroTerminado: boolean; ganador: Ganador;
}

interface FilaBd {
  codigo: string; retador: string | null; rival: string | null; para: string | null; sesion_retador: string | null; sesion_rival: string | null;
  setups: string; anulados: string; creado: string; caduca: string; estado: EstadoDuelo; r_retador: number | null; r_rival: number | null;
  azar: number | null;
}

const ALFABETO = "abcdefghijkmnpqrstuvwxyz23456789";
const CODIGO = /^[a-z2-9]{16}$/;
const DECISIONES_NIVEL_2 = ["compra", "venta", "no_operar"];
const iso = (ms: number) => new Date(ms).toISOString();
const lista = (n: number) => Array.from({ length: n }, () => "?").join(", ");
const r2 = (x: number) => Math.round(x * 100) / 100;
const noEncontrado = () => new ErrorHttp(404, "no_encontrado", "No encontrado");
const cerrado = () => new ErrorHttp(409, "duelo_cerrado", "Este duelo ya ha terminado");
const demasiados = () => new ErrorHttp(409, "demasiados_duelos", `Ya tienes ${MAX_DUELOS_ABIERTOS} duelos abiertos: espera a que acaben`);
/** Las respuestas de verdad: sin las «sin_respuesta» que el cierre apunta a lo no contestado. */
const CONTESTADA = `decision <> '${SIN_RESPUESTA}'`;

/** Un código imposible de adivinar: 16 caracteres del alfabeto de los ids (80 bits). */
const codigoNuevo = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => ALFABETO[x % 32]).join("");

async function leerDuelo(db: D1Database, codigo: string): Promise<FilaBd | null> {
  if (!CODIGO.test(codigo)) return null;
  return db.prepare("SELECT * FROM duelos WHERE codigo = ?").bind(codigo).first<FilaBd>();
}

/** POST /api/duelos (y la revancha): un registrado con apodo, como mucho 10 abiertos; `para`, el único que podrá aceptarlo. */
export async function crearDuelo(env: Env, usuario: Usuario, para: string | null): Promise<Response> {
  exigirRegistrado(usuario, "retar a alguien");
  const ahora = Date.now();
  const [yo, abiertos] = await env.DB.batch<{ apodo?: string | null; n?: number }>([
    env.DB.prepare("SELECT apodo FROM usuarios WHERE id = ?").bind(usuario.id),
    env.DB.prepare("SELECT COUNT(*) AS n FROM duelos WHERE retador = ? AND estado = 'abierto' AND caduca > ?").bind(usuario.id, iso(ahora)),
  ]);
  if (!(yo.results[0] as { apodo: string | null } | undefined)?.apodo) throw new ErrorHttp(403, "sin_apodo", "Elige un apodo para retar a alguien");
  if ((abiertos.results[0] as { n: number }).n >= MAX_DUELOS_ABIERTOS) throw demasiados();
  // sin setups con el spread por encima de medio stop (informe del 2026-12-07, punto 1b)
  const setups = await elegirNoVistos(env.DB, usuario.id, {}, SETUPS_DUELO, crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, 0, env.SETUPS);
  if (setups.length < SETUPS_DUELO) throw new ErrorHttp(422, "sin_setups", "No quedan setups suficientes para un duelo");
  const codigo = codigoNuevo();
  const sesion = crypto.randomUUID();
  // el tope de abiertos, otra vez dentro del INSERT: con varios a la vez no se pasa (auditoría del 2026-11-04, §3.2.5);
  // la sesión y sus setups, solo si se guardó el duelo
  const [guardado] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO duelos (codigo, retador, para, sesion_retador, setups, creado, caduca) SELECT ?, ?, ?, ?, ?, ?, ?
                    WHERE (SELECT COUNT(*) FROM duelos WHERE retador = ? AND estado = 'abierto' AND caduca > ?) < ${MAX_DUELOS_ABIERTOS}`)
      .bind(codigo, usuario.id, para, sesion, JSON.stringify(setups), iso(ahora), iso(ahora + HORAS_DUELO * 3_600_000), usuario.id, iso(ahora)),
    env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'duelo', 2, ?, ?, ?
                    WHERE EXISTS (SELECT 1 FROM duelos WHERE codigo = ?)`)
      .bind(sesion, usuario.id, JSON.stringify({ duelo: codigo }), iso(ahora), SETUPS_DUELO, codigo),
    ...sentenciasSesionSetups(env.DB, sesion, setups, true),
  ]);
  if (guardado.meta.changes === 0) throw demasiados();
  return json(await vista(env, usuario.id, (await leerDuelo(env.DB, codigo))!), 201);
}

/**
 * Si sigue abierto pero ya caducó (también lo cierra la tarea programada) o los dos ya contestaron los 10 (la última
 * respuesta se guardó y no llegó a cerrarlo), se cierra ahora. Devuelve la fila al día.
 */
async function alDia(env: Env, f: FilaBd): Promise<FilaBd> {
  if (f.estado !== "abierto" || (Date.parse(f.caduca) > Date.now() && !(await ambosTerminaron(env.DB, f)))) return f;
  await cerrarDuelo(env, f.codigo, Date.now());
  return (await leerDuelo(env.DB, f.codigo))!;
}

/** Si los dos jugadores ya contestaron los 10 de su sesión. */
async function ambosTerminaron(db: D1Database, f: FilaBd): Promise<boolean> {
  if (!f.sesion_retador || !f.sesion_rival) return false;
  const hechas = await db.prepare(
    `SELECT COUNT(*) FILTER (WHERE sesion = ?) AS retador, COUNT(*) FILTER (WHERE sesion = ?) AS rival FROM respuestas
     WHERE sesion IN (?, ?) AND ${CONTESTADA}`,
  ).bind(f.sesion_retador, f.sesion_rival, f.sesion_retador, f.sesion_rival).first<{ retador: number; rival: number }>();
  return !!hechas && hechas.retador >= SETUPS_DUELO && hechas.rival >= SETUPS_DUELO;
}

/** GET /api/duelos/:codigo: cualquiera con sesión, también un invitado (es lo que abre el enlace). Uno vacío ya no existe. */
export async function verDuelo(env: Env, usuario: Usuario, codigo: string): Promise<Response> {
  const leida = await leerDuelo(env.DB, codigo);
  if (!leida) throw noEncontrado();
  const f = await alDia(env, leida);
  if (f.estado === "vacio") throw noEncontrado();
  return json(await vista(env, usuario.id, f));
}

/**
 * POST /api/duelos/:codigo/aceptar: el primero que lo acepta es el rival (también un invitado), salvo el retador y, en una
 * revancha, cualquiera que no sea su rival. Los setups que ya había visto quedan anulados para los dos, y también los que
 * tiene reservados en otra sesión abierta, Entrenar incluido (auditoría del 2026-11-04, §3.2.1): el duelo los eligió el
 * retador sin saber nada de él. Con dos a la vez, la guarda `rival IS NULL` decide; repetirlo es inocuo.
 */
export async function aceptarDuelo(env: Env, usuario: Usuario, codigo: string): Promise<Response> {
  const leida = await leerDuelo(env.DB, codigo);
  if (!leida) throw noEncontrado();
  const f = await alDia(env, leida);
  if (f.rival === usuario.id) return json(await vista(env, usuario.id, f));
  if (f.estado !== "abierto") throw cerrado();
  if (f.retador === usuario.id) throw new ErrorHttp(409, "propio", "No puedes aceptar tu propio duelo");
  if (f.para && f.para !== usuario.id) throw new ErrorHttp(403, "no_es_para_ti", "Esta revancha es para otra persona");
  if (f.rival) throw new ErrorHttp(409, "duelo_ocupado", "Otra persona ya ha aceptado este duelo");
  const setups: string[] = JSON.parse(f.setups);
  const [{ results }, reservados] = await Promise.all([
    env.DB.prepare(`SELECT DISTINCT setup FROM respuestas WHERE usuario = ? AND setup IN (${lista(setups.length)})`)
      .bind(usuario.id, ...setups).all<{ setup: string }>(),
    setupsReservados(env.DB, usuario.id),
  ]);
  const anulados = setups.filter((s) => results.some((r) => r.setup === s) || reservados.has(s));
  const sesion = crypto.randomUUID();
  const gano = "EXISTS (SELECT 1 FROM duelos WHERE codigo = ? AND sesion_rival = ?)";
  await env.DB.batch([
    env.DB.prepare(`UPDATE duelos SET rival = ?, sesion_rival = ?, anulados = ?
                    WHERE codigo = ? AND rival IS NULL AND estado = 'abierto' AND (para IS NULL OR para = ?)`)
      .bind(usuario.id, sesion, JSON.stringify(anulados), codigo, usuario.id),
    env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'duelo', 2, ?, ?, ? WHERE ${gano}`)
      .bind(sesion, usuario.id, JSON.stringify({ duelo: codigo }), iso(Date.now()), SETUPS_DUELO, codigo, sesion),
    env.DB.prepare(`INSERT INTO sesion_setups (sesion, setup, orden) SELECT ?, column1, column2 FROM (VALUES ${setups.map(() => "(?, ?)").join(", ")})
                    WHERE ${gano}`).bind(sesion, ...setups.flatMap((s, i) => [s, i]), codigo, sesion),
  ]);
  const despues = (await leerDuelo(env.DB, codigo))!;
  if (despues.rival !== usuario.id) throw new ErrorHttp(409, "duelo_ocupado", "Otra persona ya ha aceptado este duelo");
  return json(await vista(env, usuario.id, despues));
}

/** El duelo de una sesión (por su filtro), o null. */
async function dueloDeSesion(db: D1Database, sesion: string): Promise<FilaBd | null> {
  return db.prepare("SELECT d.* FROM sesiones s JOIN duelos d ON d.codigo = json_extract(s.filtros, '$.duelo') WHERE s.id = ?")
    .bind(sesion).first<FilaBd>();
}

/**
 * Una respuesta del duelo: definitiva y sin nada del resultado (como en el examen). No gasta los setups de prueba del
 * invitado. Con la última de los dos, el duelo se cierra y al que terminó antes le llega un aviso al móvil (spec §12).
 */
export async function responderDuelo(env: Env, usuario: Usuario, datos: DatosSetupSesion, setup: string, decision: string,
                                     hacerFetch: typeof fetch = (r, i) => fetch(r, i)): Promise<Response> {
  if (!DECISIONES_NIVEL_2.includes(decision)) throw new ErrorHttp(400, "peticion", "Decisión no válida para este nivel");
  const f = await dueloDeSesion(env.DB, datos.id);
  if (!f) throw noEncontrado();
  if (f.estado !== "abierto" || datos.estado === "terminada" || Date.parse(f.caduca) <= Date.now()) {
    if (f.estado === "abierto") await cerrarDuelo(env, f.codigo, Date.now());
    throw cerrado();
  }
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const ahora = Date.now();
  const topes = bajoLosTopes(usuario.id, ahora);   // dentro del INSERT (auditoría del 2026-11-04, §3.2.5)
  const guardada = await env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${topes.sql} ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, datos.id, setup, datos.nivel, decision, despues.compra.r, despues.venta.r, iso(ahora), ...topes.valores).run();
  if (guardada.meta.changes === 0) {
    if (!await env.DB.prepare("SELECT 1 AS si FROM respuestas WHERE sesion = ? AND setup = ?").bind(datos.id, setup).first()) {
      return errorDeTope(env.DB, usuario.id);
    }
    return json({ error: "Este setup ya está respondido", codigo: "respondido" }, 409);
  }
  if (await ambosTerminaron(env.DB, f) && (await cerrarDuelo(env, f.codigo, Date.now())).cerrado) {
    const otro = f.retador === usuario.id ? f.rival : f.retador;
    if (otro) {
      // si el aviso falla, la respuesta sigue valiendo
      await avisarUsuarios(env, [otro], { titulo: "Tu rival ha terminado el duelo", cuerpo: "Mira quién ha ganado.", url: `/duelo/${f.codigo}` },
        Date.now(), hacerFetch).catch(() => 0);
      await env.DB.prepare("UPDATE duelos SET avisado = 1 WHERE codigo = ?").bind(f.codigo).run();
    }
  }
  return json({ ok: true }, 201);
}

interface RespuestaDuelo { sesion: string; setup: string; decision: string; r_compra: number; r_venta: number }

/**
 * Las R de los setups del duelo: de las respuestas de cualquiera de los dos o, si nadie lo contestó, de la cola de su
 * «después» (la tarea caduca duelos en la misma pasada que cierra el torneo: revisión final).
 */
async function rDeSetups(env: Env, setups: string[], respuestas: RespuestaDuelo[]): Promise<Map<string, { rCompra: number; rVenta: number }>> {
  const rs = new Map(respuestas.map((r) => [r.setup, { rCompra: r.r_compra, rVenta: r.r_venta }]));
  for (const s of setups.filter((x) => !rs.has(x))) {
    const d = await exigirResultados(env.SETUPS, s);
    rs.set(s, { rCompra: d.compra.r, rVenta: d.venta.r });
  }
  return rs;
}

async function respuestasDe(db: D1Database, f: FilaBd): Promise<RespuestaDuelo[]> {
  const sesiones = [f.sesion_retador, f.sesion_rival].filter((s): s is string => !!s);
  if (sesiones.length === 0) return [];
  const { results } = await db.prepare(
    `SELECT sesion, setup, decision, r_compra, r_venta FROM respuestas WHERE sesion IN (${lista(sesiones.length)}) AND ${CONTESTADA} ORDER BY id`,
  ).bind(...sesiones).all<RespuestaDuelo>();
  return results;
}

/**
 * Cierra un duelo abierto: las R de cada uno (sin los anulados; lo no contestado suma 0), la cifra del azar y el estado
 * (cerrado si jugaron los dos, «sin rival» si solo uno, vacío si nadie). Termina las dos sesiones, así sus respuestas se
 * revelan y quedan como «no puntúa». Lo que cada uno dejó sin contestar se apunta como «sin_respuesta», como en el examen:
 * la tabla del resultado enseña la R de los 10, así que cuentan como vistos y no vuelven a salir donde puntúan
 * (auditoría del 2026-11-04, §3.2.2). Un duelo vacío no enseña nada y no apunta nada. Idempotente.
 */
export async function cerrarDuelo(env: Env, codigo: string, ahora: number): Promise<{ cerrado: boolean }> {
  const f = await leerDuelo(env.DB, codigo);
  if (!f || f.estado !== "abierto") return { cerrado: false };
  const setups: string[] = JSON.parse(f.setups);
  const anulados = new Set<string>(JSON.parse(f.anulados));
  const respuestas = await respuestasDe(env.DB, f);
  const validos = setups.filter((s) => !anulados.has(s));
  const rs = await rDeSetups(env, validos, respuestas);
  const suma = (sesion: string | null) => r2(respuestas.filter((r) => r.sesion === sesion && !anulados.has(r.setup))
    .reduce((t, r) => t + rDe(r.decision, r.r_compra, r.r_venta), 0));
  const jugo = (sesion: string | null) => !!sesion && respuestas.some((r) => r.sesion === sesion);
  const [retador, rival] = [jugo(f.sesion_retador), jugo(f.sesion_rival)];
  const estado: EstadoDuelo = retador && rival ? "cerrado" : retador || rival ? "sin_rival" : "vacio";
  const sesiones = [f.sesion_retador, f.sesion_rival].filter((s): s is string => !!s);
  const [cierre] = await env.DB.batch([
    env.DB.prepare("UPDATE duelos SET estado = ?, r_retador = ?, r_rival = ?, azar = ?, cerrado = ? WHERE codigo = ? AND estado = 'abierto'")
      .bind(estado, retador ? suma(f.sesion_retador) : null, rival ? suma(f.sesion_rival) : null, cifraAzar(validos.map((s) => rs.get(s)!)), iso(ahora), codigo),
    env.DB.prepare(`UPDATE sesiones SET estado = 'terminada', terminada = ? WHERE estado = 'en_curso' AND id IN (${lista(sesiones.length)})`)
      .bind(iso(ahora), ...sesiones),
    env.DB.prepare(`UPDATE usuarios SET progreso_version = progreso_version + 1 WHERE id IN (SELECT usuario FROM sesiones WHERE id IN (${lista(sesiones.length)}))`)
      .bind(...sesiones),
    ...(estado === "vacio" ? [] : [env.DB.prepare(
      `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
       SELECT s.usuario, ss.sesion, ss.setup, s.nivel, '${SIN_RESPUESTA}', 0, 0, ? FROM sesion_setups ss JOIN sesiones s ON s.id = ss.sesion
       WHERE ss.sesion IN (${lista(sesiones.length)}) AND s.estado = 'terminada'
         AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = ss.sesion AND r.setup = ss.setup)
       ON CONFLICT (sesion, setup) DO NOTHING`,
    ).bind(iso(ahora), ...sesiones)]),
  ]);
  return { cerrado: cierre.meta.changes === 1 };
}

/** Paso de la tarea programada: cierra los duelos ya caducados, 3 por pasada (cada uno cuesta unas 5 consultas). */
export async function caducarDuelos(env: Env, ahora: number, lote = 3): Promise<number> {
  const { results } = await env.DB.prepare("SELECT codigo FROM duelos WHERE estado = 'abierto' AND caduca <= ? ORDER BY caduca LIMIT ?")
    .bind(iso(ahora), lote).all<{ codigo: string }>();
  for (const { codigo } of results) await cerrarDuelo(env, codigo, ahora);
  return results.length;
}

const ganadorDe = (tu: number | null, otro: number | null): Ganador =>
  tu === null || otro === null ? null : tu > otro ? "tu" : tu < otro ? "otro" : "empate";

/** Lo que ve cada uno de un duelo: el otro, su sesión y, al cerrar, el resultado desde su lado. */
async function vista(env: Env, usuarioId: string, f: FilaBd): Promise<VistaDuelo> {
  const rol = f.retador === usuarioId ? "retador" : f.rival === usuarioId ? "rival" : null;
  const ids = [f.retador, f.rival].filter((x): x is string => !!x);
  const { results: personas } = ids.length
    ? await env.DB.prepare(`SELECT id, apodo, anonimo FROM usuarios WHERE id IN (${lista(ids.length)})`).bind(...ids)
      .all<{ id: string; apodo: string | null; anonimo: number }>()
    : { results: [] };
  const jugador = (id: string | null): Jugador | null => {
    const p = personas.find((x) => x.id === id);
    return p ? { apodo: p.apodo, invitado: p.anonimo === 1 } : null;
  };
  const setups: string[] = JSON.parse(f.setups);
  const respuestas = await respuestasDe(env.DB, f);
  const mia = rol === "retador" ? f.sesion_retador : rol === "rival" ? f.sesion_rival : null;
  const suya = rol === "retador" ? f.sesion_rival : rol === "rival" ? f.sesion_retador : null;
  const de = (sesion: string | null) => respuestas.filter((r) => r.sesion === sesion);
  const ahora = Date.now();
  let resultado: VistaDuelo["resultado"] = null;
  if (rol && (f.estado === "cerrado" || f.estado === "sin_rival")) {
    const anulados: string[] = JSON.parse(f.anulados);
    // lo que aún tienes por jugar en un examen, un reto u otro duelo no se enseña hasta que lo cierres (§3.2.2)
    const [rs, ocultos] = await Promise.all([rDeSetups(env, setups, respuestas), reservadosEnOtras(env.DB, usuarioId, setups, mia ? [mia] : [])]);
    const tu = rol === "retador" ? f.r_retador : f.r_rival;
    const otro = rol === "retador" ? f.r_rival : f.r_retador;
    resultado = {
      tu: tu ?? 0, otro, azar: f.azar ?? 0, ganador: ganadorDe(tu, otro), anulados,
      setups: setups.map((s) => ({ setup: s, tu: de(mia).find((r) => r.setup === s)?.decision ?? null,
        otro: de(suya).find((r) => r.setup === s)?.decision ?? null, ...(ocultos.has(s) ? { rCompra: null, rVenta: null } : rs.get(s)!) })),
    };
  }
  return {
    codigo: f.codigo, retador: jugador(f.retador), rival: jugador(f.rival), caduca: f.caduca, estado: f.estado, rol,
    puedesAceptar: f.estado === "abierto" && Date.parse(f.caduca) > ahora && rol === null && !f.rival && (!f.para || f.para === usuarioId),
    tuSesion: mia ? { sesion: mia, setups, respondidos: de(mia).map((r) => r.setup) } : null,
    otroTerminado: de(suya).length >= SETUPS_DUELO,
    resultado,
  };
}

/** GET /api/duelos: tus duelos (abiertos, revanchas por aceptar y los 20 últimos cerrados) y tu balance. Solo registrados. */
export async function misDuelos(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario, "ver tus duelos");
  const caducados = await env.DB.prepare(
    "SELECT codigo FROM duelos WHERE estado = 'abierto' AND caduca <= ? AND (retador = ?2 OR rival = ?2 OR para = ?2) LIMIT 5",
  ).bind(iso(Date.now()), usuario.id).all<{ codigo: string }>();
  for (const { codigo } of caducados.results) await cerrarDuelo(env, codigo, Date.now());
  const { results } = await env.DB.prepare(
    `SELECT d.codigo, d.retador, d.rival, d.para, d.estado, d.caduca, d.r_retador, d.r_rival, d.creado,
            o.apodo AS otro_apodo, o.anonimo AS otro_anonimo,
            (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = d.sesion_retador AND r.${CONTESTADA}) AS hechas_retador,
            (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = d.sesion_rival AND r.${CONTESTADA}) AS hechas_rival
     FROM duelos d LEFT JOIN usuarios o ON o.id = CASE WHEN d.retador = ?1 THEN COALESCE(d.rival, d.para) ELSE d.retador END
     WHERE (d.retador = ?1 OR d.rival = ?1 OR d.para = ?1) AND d.estado <> 'vacio'
     ORDER BY d.estado = 'abierto' DESC, d.creado DESC LIMIT ${MAX_DUELOS_ABIERTOS * 2 + 20}`,
  ).bind(usuario.id).all<{
    codigo: string; retador: string | null; rival: string | null; para: string | null; estado: EstadoDuelo; caduca: string; r_retador: number | null;
    r_rival: number | null; otro_apodo: string | null; otro_anonimo: number | null; hechas_retador: number; hechas_rival: number;
  }>();
  // el balance, de todos tus duelos cerrados: la lista solo trae los últimos
  const balance = (await env.DB.prepare(
    `SELECT COUNT(CASE WHEN mia > suya THEN 1 END) AS ganados, COUNT(CASE WHEN mia = suya THEN 1 END) AS empatados,
            COUNT(CASE WHEN mia < suya THEN 1 END) AS perdidos
     FROM (SELECT CASE WHEN retador = ?1 THEN r_retador ELSE r_rival END AS mia, CASE WHEN retador = ?1 THEN r_rival ELSE r_retador END AS suya
           FROM duelos WHERE estado = 'cerrado' AND (retador = ?1 OR rival = ?1))`,
  ).bind(usuario.id).first<{ ganados: number; empatados: number; perdidos: number }>())!;
  const duelos: FilaDuelo[] = [];
  let cerrados = 0;
  for (const d of results) {
    const soyRetador = d.retador === usuario.id;
    const ganador = d.estado === "cerrado" ? ganadorDe(soyRetador ? d.r_retador : d.r_rival, soyRetador ? d.r_rival : d.r_retador) : null;
    if (d.estado !== "abierto" && ++cerrados > 20) continue;
    duelos.push({
      codigo: d.codigo, rol: soyRetador ? "retador" : "rival", estado: d.estado, caduca: d.caduca, ganador,
      otro: d.otro_anonimo === null ? null : { apodo: d.otro_apodo, invitado: d.otro_anonimo === 1 },
      tuTerminado: (soyRetador ? d.hechas_retador : d.hechas_rival) >= SETUPS_DUELO,
      otroTerminado: (soyRetador ? d.hechas_rival : d.hechas_retador) >= SETUPS_DUELO,
    });
  }
  return json({ duelos, balance });
}

/** POST /api/duelos/:codigo/revancha: uno de los dos, con el duelo ya cerrado, reta al otro; solo él podrá aceptarla. */
export async function revancha(env: Env, usuario: Usuario, codigo: string): Promise<Response> {
  const f = await leerDuelo(env.DB, codigo);
  if (!f || (f.retador !== usuario.id && f.rival !== usuario.id)) throw noEncontrado();
  if (f.estado !== "cerrado" && f.estado !== "sin_rival") throw new ErrorHttp(409, "duelo_cerrado", "La revancha, cuando acabe este duelo");
  const otro = f.retador === usuario.id ? f.rival : f.retador;
  if (!otro) throw new ErrorHttp(409, "duelo_cerrado", "Tu rival ya no está");
  return crearDuelo(env, usuario, otro);
}
