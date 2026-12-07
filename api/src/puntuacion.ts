/**
 * Puntuar en la API (spec del hito 8, §4.1 a §4.3, §10 y §11, y spec del 2026-10-29, §4.2 y §4.3): cada respuesta de
 * examen revelada de un registrado es una partida de Glicko-2 contra el setup, solo la primera de cada setup y en el
 * orden en que se dieron, `(creada, id)`, también las «sin_respuesta» de un examen cerrado antes de tiempo (partidas
 * perdidas); las de Entrenar, el fondeo y el reto diario se guardan como «no puntúa» (las de Entrenar y el fondeo, ya
 * al responder: se revelan en el acto y nunca puntúan, y así no pasan por el índice de pendientes, que eran 3 escrituras
 * más cada una; simulación de carga del 2026-12-07). Se acepta un caso que no puede darse sin cambiar el catálogo de
 * grupo: si un setup con una respuesta de examen o del torneo ya revelada pero aún sin puntuar saliera después en
 * Entrenar o el fondeo, esa respuesta nueva le quitaría la vez a la vieja. Un solo
 * camino, `puntuarPendientes`, que llaman el entrenamiento y el fondeo al responder, el cierre del examen, la 5.ª del
 * reto diario y «Tu rango»; así lo pendiente se resuelve en la primera de ellas. Cada llamada hace una lectura de las
 * pendientes, un lote de lecturas (el usuario, sus setups, cuáles ya no puntúan y su mes), juega en memoria y escribe en
 * un solo lote de pocas sentencias (decisión 3 del plan).
 */
import {
  CALIBRACION, TIPOS_QUE_PUNTUAN, type ConteoAciertos, type DecisionRevelada, type Dificultad, type Division, type Glicko, MARGEN_INICIAL, PUNTUACION_INICIAL,
  type Rango, VOLATILIDAD_INICIAL, envejecer, fechaUtc, insigniaDe, jugarPartida, pctAciertos, periodoDe, rangoDe, reiniciar,
  setupInicial, sumarAcierto,
} from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { COLUMNAS_DECISION, type FilaDecision, aDecision } from "./examenes";
import { json } from "./http";
import { esLeyenda } from "./rankings";
import { insigniasDe, sentenciasCerrarTemporada } from "./temporadas";
import { medallasDe } from "./medallas";

/** `calibrando`: las partidas jugadas mientras sean menos de 20, si no null. `leyenda`: false hasta la tarea 9. */
export interface VistaRango { puntuacion: number; rango: Rango; division: Division; calibrando: number | null; leyenda: boolean }
/** El cambio es la diferencia de las puntuaciones redondeadas (decisión 4 del plan). */
export interface CambioPuntuacion { cambio: number; antes: VistaRango; despues: VistaRango }

/** Como mucho las que se puntúan en una llamada (decisión 2 del plan); el resto, en la siguiente. */
export const MAX_PENDIENTES = 60;
const DIA_MS = 86_400_000;

export type TipoSesion = "entrenamiento" | "examen" | "fondeo" | "diario" | "semanal" | "duelo";
/** Una respuesta pendiente y ya revelada, con el tipo de su sesión. */
/**
 * `anulado`: un setup del duelo anulado para quien aceptó (ya lo había visto o lo tenía en un examen, un reto u otro duelo
 * abiertos): el duelo no le enseña su R, así que no cuenta como visto (revisión final de la auditoría del 2026-11-04).
 */
export interface Pendiente { tipo: TipoSesion; d: DecisionRevelada; anulado?: boolean }
/** El usuario: su Glicko, las partidas jugadas y el instante de la última (ms), o null si no ha jugado ninguna. */
export interface Jugador { glicko: Glicko; partidas: number; ultima: number | null }
/** Un setup en un nivel. */
export interface SetupJugado { glicko: Glicko; partidas: number }
/** El conteo del % de un mes y el instante en que cambió por última vez. */
export interface MesAciertos { conteo: ConteoAciertos; alcanzado: number }
/**
 * Lo de un usuario mientras se puntúa: el jugador, los setups que ya no puntúan (los ya puntuados y los que vio fuera del
 * examen), su puntuación al acabar cada día UTC y su conteo de cada mes. `jugarPendiente` la va cambiando.
 */
export interface Ficha {
  jugador: Jugador; puntuados: Set<string>; dias: Map<string, number>; meses: Map<string, MesAciertos>;
  maxima?: number | null;   // la puntuación más alta de la temporada con la calibración hecha (la insignia, spec del hito 9, §5.3)
}
/**
 * Lo que pasó con una respuesta: puntúa (1, con `puntos`) o no (0: no es de examen, o ese setup ya no puntuaba). Si
 * puntúa, `usuario` es el jugador con el que jugó la partida (ya envejecido), para repetir la del setup si choca al
 * escribirla.
 */
export interface Jugada { pendiente: Pendiente; puntua: 0 | 1; puntos: number | null; usuario?: Glicko }

export const JUGADOR_INICIAL: Jugador = {
  glicko: { puntuacion: PUNTUACION_INICIAL, margen: MARGEN_INICIAL, volatilidad: VOLATILIDAD_INICIAL }, partidas: 0, ultima: null,
};
const SIN_ACIERTOS: ConteoAciertos = { buenas: 0, decisiones: 0 };

export const claveSetup = (setup: string, nivel: number) => `${setup}:${nivel}`;
const diasUtc = (desde: number, hasta: number) => Math.floor(hasta / DIA_MS) - Math.floor(desde / DIA_MS);
const iso = (instante: number) => new Date(instante).toISOString();

/**
 * Juega en `instante` una respuesta pendiente: si es de examen y ese setup no está en `puntuados`, la partida contra él
 * (antes, el margen del usuario crece por los días UTC sin jugar) y su suma al % del mes. Si no, no puntúa; y el setup que se ve
 * fuera del examen ya no puntúa en uno, como si se hubiera puntuado.
 */
export function jugarPendiente(f: Ficha, setups: Map<string, SetupJugado>, p: Pendiente, instante: number): Jugada {
  const { d } = p;
  if (!(TIPOS_QUE_PUNTUAN as readonly string[]).includes(p.tipo) || f.puntuados.has(d.setup)) {   // el examen y el torneo semanal (spec del hito 9, §6)
    if (!p.anulado) f.puntuados.add(d.setup);
    return { pendiente: p, puntua: 0, puntos: null };
  }
  const clave = claveSetup(d.setup, d.nivel);
  const s = setups.get(clave) ?? { glicko: setupInicial(d.nivel, d.categorias.dificultad as Dificultad), partidas: 0 };
  const j = f.jugador;
  const usuario = j.ultima === null ? j.glicko : envejecer(j.glicko, diasUtc(j.ultima, instante));
  const partida = jugarPartida(usuario, s.glicko, d);
  f.jugador = { glicko: partida.usuario, partidas: j.partidas + 1, ultima: instante };
  if (f.jugador.partidas >= CALIBRACION) f.maxima = Math.max(f.maxima ?? -Infinity, partida.usuario.puntuacion);
  setups.set(clave, { glicko: partida.setup, partidas: s.partidas + 1 });
  f.puntuados.add(d.setup);
  f.dias.set(fechaUtc(instante), partida.usuario.puntuacion);
  const mes = periodoDe("mes", instante).clave;
  const antes = f.meses.get(mes)?.conteo ?? SIN_ACIERTOS;
  const despues = sumarAcierto(antes, d);   // solo el nivel 2
  if (despues !== antes) f.meses.set(mes, { conteo: despues, alcanzado: instante });
  return { pendiente: p, puntua: 1, puntos: Math.round(partida.usuario.puntuacion) - Math.round(j.glicko.puntuacion), usuario };
}

export function vistaDe(j: Jugador): VistaRango {
  const puntuacion = Math.round(j.glicko.puntuacion);
  const { rango, division } = rangoDe(puntuacion);
  return { puntuacion, rango, division, calibrando: j.partidas < CALIBRACION ? j.partidas : null, leyenda: false };
}

export interface FilaPuntuacion {
  puntuacion: number; margen: number; volatilidad: number; partidas: number; ultima: string; temporada?: string | null; maxima?: number | null;
}
export interface FilaSetupPuntuado { setup: string; nivel: number; puntuacion: number; margen: number; volatilidad: number; partidas: number }
interface FilaMes { buenas: number; decisiones: number; alcanzado: string }

export const jugadorDe = (f: FilaPuntuacion | null): Jugador => f
  ? { glicko: { puntuacion: f.puntuacion, margen: f.margen, volatilidad: f.volatilidad }, partidas: f.partidas, ultima: Date.parse(f.ultima) }
  : JUGADOR_INICIAL;
export const setupDeFila = (f: FilaSetupPuntuado): SetupJugado =>
  ({ glicko: { puntuacion: f.puntuacion, margen: f.margen, volatilidad: f.volatilidad }, partidas: f.partidas });
const lista = (n: number) => Array.from({ length: n }, () => "?").join(", ");
/** De `n` en `n`: los lotes de filas de una sentencia, sin pasar de los 100 parámetros de D1. */
const trozos = <T>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const MAX_PARAMETROS = 100;

/** Lo que hace falta para puntuar las pendientes de un usuario, leído en dos viajes a D1. */
interface Leido { pendientes: Pendiente[]; jugador: Jugador; setups: Map<string, SetupJugado>; puntuados: Set<string>; mes: string;
  delMes: MesAciertos | undefined;
  temporada: { clave: string; inicio: string; vieja: boolean };   // vieja: la fila es de una temporada anterior y se reinicia antes de jugar
  maxima: number | null }

/** La respuesta `r` es de un duelo que aceptó su usuario y ese setup quedó anulado para él (ver `Pendiente`). */
const ANULADO_EN_DUELO = `EXISTS (SELECT 1 FROM duelos d WHERE d.rival = r.usuario AND d.sesion_rival = r.sesion
                                                    AND instr(d.anulados, '"' || r.setup || '"') > 0)`;

async function leer(db: D1Database, usuarioId: string, ahora: number): Promise<Leido | null> {
  // las reveladas: entrenamiento y fondeo al responder; examen y reto diario, con la sesión ya terminada. Por el índice
  // parcial: sin él, SQLite prefiere (usuario, creada) y recorre desde la más antigua todas las ya puntuadas
  const { results } = await db.prepare(
    `SELECT ${COLUMNAS_DECISION}, s.tipo, CASE WHEN s.tipo = 'duelo' THEN ${ANULADO_EN_DUELO} ELSE 0 END AS anulado
     FROM respuestas r INDEXED BY respuestas_pendientes
     JOIN sesiones s ON s.id = r.sesion JOIN setups st ON st.id = r.setup
     WHERE r.usuario = ? AND r.puntua IS NULL AND (s.tipo IN ('entrenamiento', 'fondeo') OR s.estado = 'terminada')
     ORDER BY r.creada, r.id LIMIT ${MAX_PENDIENTES}`,
  ).bind(usuarioId).all<FilaDecision & { tipo: TipoSesion; anulado: number }>();
  if (results.length === 0) return null;
  const ids = [...new Set(results.map((f) => f.setup))];
  const mes = periodoDe("mes", ahora).clave;
  const [usuario, setups, puntuados, delMes] = await db.batch([
    db.prepare("SELECT puntuacion, margen, volatilidad, partidas, ultima, temporada, maxima FROM puntuaciones WHERE usuario = ?").bind(usuarioId),
    db.prepare(`SELECT setup, nivel, puntuacion, margen, volatilidad, partidas FROM puntuaciones_setups WHERE setup IN (${lista(ids.length)})`)
      .bind(...ids),
    // también los que no puntuaron (0): los que llegaron en una fusión (spec §18) o se vieron fuera del examen
    db.prepare(`SELECT DISTINCT setup FROM respuestas r WHERE usuario = ? AND puntua IS NOT NULL AND setup IN (${lista(ids.length)})
                AND NOT ${ANULADO_EN_DUELO}`).bind(usuarioId, ...ids),
    db.prepare("SELECT buenas, decisiones, alcanzado FROM aciertos_mes WHERE usuario = ? AND mes = ?").bind(usuarioId, mes),
  ]);
  const filaUsuario = (usuario.results[0] as FilaPuntuacion | undefined) ?? null;
  const filaMes = delMes.results[0] as FilaMes | undefined;
  const actual = periodoDe("temporada", ahora);
  // de una temporada anterior: se guarda y se reinicia en el mismo lote que juega (si la tarea programada no lo hizo ya)
  const vieja = !!filaUsuario?.temporada && filaUsuario.temporada < actual.clave;
  const jugador = jugadorDe(filaUsuario);
  return {
    pendientes: results.map((f) => ({ tipo: f.tipo, d: aDecision(f), anulado: f.anulado === 1 })),
    jugador: vieja ? { ...jugador, glicko: reiniciar(jugador.glicko) } : jugador,
    temporada: { clave: actual.clave, inicio: iso(actual.inicio), vieja },
    maxima: vieja ? null : filaUsuario?.maxima ?? null,
    setups: new Map((setups.results as FilaSetupPuntuado[]).map((f) => [claveSetup(f.setup, f.nivel), setupDeFila(f)])),
    puntuados: new Set((puntuados.results as { setup: string }[]).map((f) => f.setup)),
    mes,
    delMes: filaMes && { conteo: { buenas: filaMes.buenas, decisiones: filaMes.decisiones }, alcanzado: Date.parse(filaMes.alcanzado) },
  };
}

/** Una guarda: la sentencia solo se aplica si la fila del usuario es la que escribió este lote. */
interface Guarda { sql: string; valores: unknown[] }
const SIN_GUARDA: Guarda = { sql: "true", valores: [] };

/**
 * Los setups jugados, de 16 en 16 por sentencia. Cada uno se jugó una vez en el lote, así que sus partidas nuevas son las
 * leídas más una: `WHERE partidas = excluded.partidas - 1` es «no ha cambiado desde que lo leí». RETURNING dice cuáles se
 * aplicaron.
 */
function sentenciasSetups(db: D1Database, filas: { setup: string; nivel: number; s: SetupJugado }[], g: Guarda): D1PreparedStatement[] {
  return trozos(filas, Math.floor((MAX_PARAMETROS - g.valores.length) / 6)).map((t) => db.prepare(
    `INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas)
     SELECT column1, column2, column3, column4, column5, column6 FROM (VALUES ${t.map(() => "(?, ?, ?, ?, ?, ?)").join(", ")}) WHERE ${g.sql}
     ON CONFLICT (setup, nivel) DO UPDATE SET puntuacion = excluded.puntuacion, margen = excluded.margen, volatilidad = excluded.volatilidad,
       partidas = excluded.partidas WHERE puntuaciones_setups.partidas = excluded.partidas - 1
     RETURNING setup, nivel`,
  ).bind(...t.flatMap((f) => [f.setup, f.nivel, f.s.glicko.puntuacion, f.s.glicko.margen, f.s.glicko.volatilidad, f.s.partidas]), ...g.valores));
}

type Resultado = { porSetup: Map<string, number>; cambio: CambioPuntuacion | null };

/**
 * Escribe en un lote lo jugado, con varias filas por sentencia: así un lote de 60 respuestas son unas 10 sentencias, y la
 * petición entera queda lejos del tope de consultas de D1 (contando cada sentencia del lote como una).
 * - La fila del usuario va con `WHERE partidas = ?` (las leídas) y lleva el instante de esta petición en `ultima`.
 * - Todo lo demás se aplica solo si la fila del usuario es exactamente la que escribe este lote, instante incluido
 *   (`g`): si otra petición del mismo usuario se adelantó, no se aplica nada y devuelve null para repetirlo entero.
 * - Los setups van con su propia comprobación; uno que chocó se relee y se repite una vez (decisión 3 del plan).
 */
async function escribir(db: D1Database, usuarioId: string, l: Leido, ahora: number): Promise<Resultado | null> {
  const ficha: Ficha = { jugador: l.jugador, puntuados: l.puntuados, dias: new Map(), meses: new Map(l.delMes ? [[l.mes, l.delMes]] : []),
                         maxima: l.maxima };
  const setups = new Map(l.setups);
  const jugadas = l.pendientes.map((p) => jugarPendiente(ficha, setups, p, ahora));
  const partidas = jugadas.filter((j) => j.puntua === 1);
  const nuevo = ficha.jugador;
  const cuando = iso(ahora);
  const g: Guarda = partidas.length
    ? { sql: "EXISTS (SELECT 1 FROM puntuaciones WHERE usuario = ? AND partidas = ? AND puntuacion = ? AND ultima = ?)",
        valores: [usuarioId, nuevo.partidas, nuevo.glicko.puntuacion, cuando] }
    : SIN_GUARDA;   // sin partidas solo hay «no puntúa», que sale del tipo y de lo ya puntuado: no depende de este lote

  // la temporada vieja se guarda y se reinicia antes de nada (idempotente: si la tarea se adelantó, no cambia nada)
  const sentencias: D1PreparedStatement[] = l.temporada.vieja
    ? sentenciasCerrarTemporada(db, l.temporada.clave, l.temporada.inicio, usuarioId) : [];
  const filaUsuario = sentencias.length;
  if (partidas.length) {
    sentencias.push(db.prepare(
      `INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (usuario) DO UPDATE SET puntuacion = excluded.puntuacion, margen = excluded.margen, volatilidad = excluded.volatilidad,
         partidas = excluded.partidas, ultima = excluded.ultima, alcanzado = excluded.alcanzado, temporada = excluded.temporada, maxima = excluded.maxima
       WHERE puntuaciones.partidas = ?`,
    ).bind(usuarioId, nuevo.glicko.puntuacion, nuevo.glicko.margen, nuevo.glicko.volatilidad, nuevo.partidas, cuando, cuando, l.temporada.clave,
           ficha.maxima ?? null, l.jugador.partidas));   // 0 si no tenía fila: si otra la crea entretanto, choca
  }
  const inicioPuntuadas = sentencias.length;
  for (const t of trozos(partidas, Math.floor((MAX_PARAMETROS - g.valores.length) / 3))) {
    sentencias.push(db.prepare(
      `UPDATE respuestas SET puntua = 1, puntos = CASE id ${t.map(() => "WHEN ? THEN ?").join(" ")} END
       WHERE puntua IS NULL AND id IN (${lista(t.length)}) AND ${g.sql} RETURNING id`,
    ).bind(...t.flatMap((j) => [j.pendiente.d.id!, j.puntos]), ...t.map((j) => j.pendiente.d.id!), ...g.valores));
  }
  const finPuntuadas = sentencias.length;
  for (const t of trozos(jugadas.filter((j) => j.puntua === 0), MAX_PARAMETROS - g.valores.length)) {
    sentencias.push(db.prepare(`UPDATE respuestas SET puntua = 0 WHERE puntua IS NULL AND id IN (${lista(t.length)}) AND ${g.sql}`)
      .bind(...t.map((j) => j.pendiente.d.id!), ...g.valores));
  }
  const inicioSetups = sentencias.length;
  sentencias.push(...sentenciasSetups(db, partidas.map((j) => {
    const { setup, nivel } = j.pendiente.d;
    return { setup, nivel, s: setups.get(claveSetup(setup, nivel))! };
  }), g));
  const finSetups = sentencias.length;
  for (const [fecha, puntuacion] of ficha.dias) {
    sentencias.push(db.prepare(
      `INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) SELECT ?, ?, ? WHERE ${g.sql}
       ON CONFLICT (usuario, fecha) DO UPDATE SET puntuacion = excluded.puntuacion`,
    ).bind(usuarioId, fecha, puntuacion, ...g.valores));
  }
  const delMes = ficha.meses.get(l.mes);
  if (delMes && delMes !== l.delMes) sentencias.push(sentenciaMes(db, usuarioId, l.mes, delMes, g));

  const resultados = await db.batch(sentencias);
  if (partidas.length && resultados[filaUsuario].meta.changes === 0) return null;   // otra petición del mismo usuario se adelantó

  const devueltos = <T>(desde: number, hasta: number) => resultados.slice(desde, hasta).flatMap((r) => r.results as T[]);
  const marcadas = new Set(devueltos<{ id: number }>(inicioPuntuadas, finPuntuadas).map((f) => f.id));
  const aplicados = new Set(devueltos<{ setup: string; nivel: number }>(inicioSetups, finSetups).map((f) => claveSetup(f.setup, f.nivel)));
  const porSetup = new Map<string, number>();
  const choques: Jugada[] = [];   // setups que otro movió, de respuestas que sí marcó este lote
  for (const j of partidas) {
    const { id, setup, nivel } = j.pendiente.d;
    if (!marcadas.has(id!)) continue;
    porSetup.set(setup, j.puntos!);
    if (!aplicados.has(claveSetup(setup, nivel))) choques.push(j);
  }
  if (choques.length) await repetirSetups(db, choques);
  return { porSetup, cambio: partidas.length ? { cambio: vistaDe(nuevo).puntuacion - vistaDe(l.jugador).puntuacion,
                                                 antes: vistaDe(l.jugador), despues: vistaDe(nuevo) } : null };
}

/** El conteo del mes, con su %, con los totales ya sumados (lo leído más lo de este lote). */
function sentenciaMes(db: D1Database, usuarioId: string, mes: string, m: MesAciertos, g: Guarda): D1PreparedStatement {
  const c = m.conteo;
  return db.prepare(
    `INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado) SELECT ?, ?, ?, ?, ?, ? WHERE ${g.sql}
     ON CONFLICT (usuario, mes) DO UPDATE SET buenas = excluded.buenas, decisiones = excluded.decisiones, pct = excluded.pct,
       alcanzado = excluded.alcanzado`,
  ).bind(usuarioId, mes, c.buenas, c.decisiones, pctAciertos(c), iso(m.alcanzado), ...g.valores);
}

/**
 * La partida de los setups que otro movió entre leer y escribir, otra vez sobre su valor releído y contra el mismo
 * usuario; si vuelve a chocar, se salta (spec §11: la del usuario ya se aplicó).
 */
async function repetirSetups(db: D1Database, choques: Jugada[]): Promise<void> {
  const ids = [...new Set(choques.map((j) => j.pendiente.d.setup))];
  const { results } = await db.prepare(
    `SELECT setup, nivel, puntuacion, margen, volatilidad, partidas FROM puntuaciones_setups WHERE setup IN (${lista(ids.length)})`,
  ).bind(...ids).all<FilaSetupPuntuado>();
  const releidos = new Map(results.map((f) => [claveSetup(f.setup, f.nivel), setupDeFila(f)]));
  await db.batch(sentenciasSetups(db, choques.map((j) => {
    const { d } = j.pendiente;
    const s = releidos.get(claveSetup(d.setup, d.nivel)) ?? { glicko: setupInicial(d.nivel, d.categorias.dificultad as Dificultad), partidas: 0 };
    return { setup: d.setup, nivel: d.nivel, s: { glicko: jugarPartida(j.usuario!, s.glicko, d).setup, partidas: s.partidas + 1 } };
  }), SIN_GUARDA));
}

/**
 * Puntúa, en orden y como mucho 60, las respuestas reveladas y pendientes del usuario. Al invitado no le toca nada (sus
 * respuestas esperan a que la cuenta sea registrada). `porSetup`: los puntos de cada setup que ha puntuado esta llamada;
 * `cambio`: el de todas juntas, o null si no ha puntuado ninguna.
 */
export async function puntuarPendientes(db: D1Database, usuario: { id: string; anonimo: boolean }, ahora: number): Promise<Resultado> {
  let resultado: Resultado = { porSetup: new Map(), cambio: null };
  if (usuario.anonimo) return resultado;
  for (let intento = 0; intento < 2; intento++) {
    const leido = await leer(db, usuario.id, ahora);
    if (!leido) break;
    const escrito = await escribir(db, usuario.id, leido, ahora);
    if (escrito) {
      resultado = escrito;
      break;
    }
  }   // si chocó dos veces con otra petición suya, lo pendiente sigue ahí para la siguiente
  return resultado;
}

export async function vistaRango(db: D1Database, usuarioId: string): Promise<VistaRango> {
  const fila = await db.prepare("SELECT puntuacion, margen, volatilidad, partidas, ultima FROM puntuaciones WHERE usuario = ?")
    .bind(usuarioId).first<FilaPuntuacion>();
  return vistaDe(jugadorDe(fila));
}

/** La gráfica de la puntuación, un punto por día UTC (la de «Tu rango», desde el inicio de la temporada, y la del perfil público). */
export async function graficaDe(db: D1Database, usuarioId: string, desde?: string): Promise<{ fecha: string; puntuacion: number }[]> {
  const { results } = await db.prepare(`SELECT fecha, puntuacion FROM puntuaciones_dias WHERE usuario = ?${desde ? " AND fecha >= ?" : ""} ORDER BY fecha`)
    .bind(usuarioId, ...(desde ? [desde] : [])).all<{ fecha: string; puntuacion: number }>();
  return results.map((d) => ({ fecha: d.fecha, puntuacion: Math.round(d.puntuacion) }));
}

/**
 * GET /api/yo/rango: la vista, la puntuación en que empieza el tramo de arriba (null en Maestro I), la gráfica de la
 * temporada (un punto por día UTC), la temporada, el mejor rango de la temporada y las insignias de las anteriores (spec
 * del hito 9, §5.6). Antes puntúa lo pendiente (lo del invitado recién registrado, o un torneo ya cerrado).
 */
export async function verRango(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const ahora = Date.now();
  await puntuarPendientes(env.DB, usuario, ahora);
  const temporada = periodoDe("temporada", ahora);
  const leerFila = () => env.DB.prepare("SELECT puntuacion, margen, volatilidad, partidas, ultima, temporada, maxima FROM puntuaciones WHERE usuario = ?")
    .bind(usuario.id).first<FilaPuntuacion>();
  let fila = await leerFila();
  // la temporada nueva también al leer (spec §5.5): si la tarea aún no ha pasado, se guarda la vieja y se reinicia aquí
  if (fila?.temporada && fila.temporada < temporada.clave) {
    await env.DB.batch(sentenciasCerrarTemporada(env.DB, temporada.clave, iso(temporada.inicio), usuario.id));
    fila = await leerFila();
  }
  const [grafica, insignias, medallas] = await Promise.all([
    graficaDe(env.DB, usuario.id, iso(temporada.inicio).slice(0, 10)),
    insigniasDe(env.DB, usuario.id),
    medallasDe(env.DB, usuario.id),
  ]);
  const vista = vistaDe(jugadorDe(fila));
  const { siguiente } = rangoDe(vista.puntuacion);
  const leyenda = vista.calibrando === null && await esLeyenda(env, usuario.id, vista.puntuacion);
  const mejor = fila?.temporada === temporada.clave && fila.maxima != null ? insigniaDe(fila.maxima) : null;
  return json({ ...vista, leyenda, siguiente: siguiente === null ? null : Math.ceil(siguiente), grafica,
                temporada: { clave: temporada.clave, cierra: iso(temporada.fin) }, mejor, insignias, medallas });
}
