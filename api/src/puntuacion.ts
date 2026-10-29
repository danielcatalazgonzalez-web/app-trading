/**
 * Puntuar en la API (spec del hito 8, §4.1 a §4.3, §10 y §11): cada respuesta revelada de un registrado es una partida de
 * Glicko-2 contra el setup, solo la primera de cada setup y en el orden en que se dieron, `(creada, id)`. Un solo camino,
 * `puntuarPendientes`, que llaman el entrenamiento y el fondeo al responder, el cierre del examen, la 5.ª del reto diario
 * y «Tu rango»; así lo pendiente del invitado que se registra se puntúa en la primera de ellas. Cada llamada hace una
 * lectura de las pendientes, un lote de lecturas (el usuario, sus setups, cuáles ya puntuó y su mes), juega en memoria y
 * escribe en un solo lote de pocas sentencias (decisión 3 del plan); después rehace la semana de los retos diarios que
 * ha puntuado.
 */
import {
  CALIBRACION, type ConteoAciertos, type DecisionRevelada, type Dificultad, type Division, type Glicko, MARGEN_INICIAL, PUNTUACION_INICIAL,
  type Rango, VOLATILIDAD_INICIAL, aciertoEquilibrado, envejecer, fechaUtc, jugarPartida, periodoDe, rTotalDiario, rangoDe, semanaDeFecha,
  setupInicial, sumarAcierto, sumarDias,
} from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { COLUMNAS_DECISION, type FilaDecision, aDecision } from "./examenes";
import { json } from "./http";
import { esLeyenda } from "./rankings";

/** `calibrando`: las partidas jugadas mientras sean menos de 20, si no null. `leyenda`: false hasta la tarea 9. */
export interface VistaRango { puntuacion: number; rango: Rango; division: Division; calibrando: number | null; leyenda: boolean }
/** El cambio es la diferencia de las puntuaciones redondeadas (decisión 4 del plan). */
export interface CambioPuntuacion { cambio: number; antes: VistaRango; despues: VistaRango }

/** Como mucho las que se puntúan en una llamada (decisión 2 del plan); el resto, en la siguiente. */
export const MAX_PENDIENTES = 60;
const DIA_MS = 86_400_000;

export type TipoSesion = "entrenamiento" | "examen" | "fondeo" | "diario";
/** Una respuesta pendiente y ya revelada, con el tipo de su sesión. */
export interface Pendiente { tipo: TipoSesion; d: DecisionRevelada }
/** El usuario: su Glicko, las partidas jugadas y el instante de la última (ms), o null si no ha jugado ninguna. */
export interface Jugador { glicko: Glicko; partidas: number; ultima: number | null }
/** Un setup en un nivel. */
export interface SetupJugado { glicko: Glicko; partidas: number }
/** El conteo del % de un mes y el instante en que cambió por última vez. */
export interface MesAciertos { conteo: ConteoAciertos; alcanzado: number }
/**
 * Lo de un usuario mientras se puntúa: el jugador, los setups que ya puntuó, su puntuación al acabar cada día UTC y su
 * conteo de cada mes. `jugarPendiente` la va cambiando.
 */
export interface Ficha { jugador: Jugador; puntuados: Set<string>; dias: Map<string, number>; meses: Map<string, MesAciertos> }
/**
 * Lo que pasó con una respuesta: puntúa (1, con `puntos`) o no (0, ese setup ya se había puntuado). Si puntúa, `usuario`
 * es el jugador con el que jugó la partida (ya envejecido), para repetir la del setup si choca al escribirla.
 */
export interface Jugada { pendiente: Pendiente; puntua: 0 | 1; puntos: number | null; usuario?: Glicko }

export const JUGADOR_INICIAL: Jugador = {
  glicko: { puntuacion: PUNTUACION_INICIAL, margen: MARGEN_INICIAL, volatilidad: VOLATILIDAD_INICIAL }, partidas: 0, ultima: null,
};
const SIN_ACIERTOS: ConteoAciertos = { ganVistos: 0, ganCogidos: 0, perdVistos: 0, perdEvitados: 0, decisiones: 0 };

export const claveSetup = (setup: string, nivel: number) => `${setup}:${nivel}`;
const diasUtc = (desde: number, hasta: number) => Math.floor(hasta / DIA_MS) - Math.floor(desde / DIA_MS);
const iso = (instante: number) => new Date(instante).toISOString();

/**
 * Juega en `instante` una respuesta pendiente: la partida contra su setup si es la primera de ese setup (antes, el margen
 * del usuario crece por los días UTC sin jugar); si no, no puntúa. Solo el entrenamiento suma al % del mes.
 */
export function jugarPendiente(f: Ficha, setups: Map<string, SetupJugado>, p: Pendiente, instante: number): Jugada {
  const { d } = p;
  if (f.puntuados.has(d.setup)) return { pendiente: p, puntua: 0, puntos: null };
  const clave = claveSetup(d.setup, d.nivel);
  const s = setups.get(clave) ?? { glicko: setupInicial(d.nivel, d.categorias.dificultad as Dificultad), partidas: 0 };
  const j = f.jugador;
  const usuario = j.ultima === null ? j.glicko : envejecer(j.glicko, diasUtc(j.ultima, instante));
  const partida = jugarPartida(usuario, s.glicko, d);
  f.jugador = { glicko: partida.usuario, partidas: j.partidas + 1, ultima: instante };
  setups.set(clave, { glicko: partida.setup, partidas: s.partidas + 1 });
  f.puntuados.add(d.setup);
  f.dias.set(fechaUtc(instante), partida.usuario.puntuacion);
  if (p.tipo === "entrenamiento") {
    const mes = periodoDe("mes", instante).clave;
    const antes = f.meses.get(mes)?.conteo ?? SIN_ACIERTOS;
    const despues = sumarAcierto(antes, d);   // sin «Dudo» ni el nivel 2
    if (despues !== antes) f.meses.set(mes, { conteo: despues, alcanzado: instante });
  }
  return { pendiente: p, puntua: 1, puntos: Math.round(partida.usuario.puntuacion) - Math.round(j.glicko.puntuacion), usuario };
}

export function vistaDe(j: Jugador): VistaRango {
  const puntuacion = Math.round(j.glicko.puntuacion);
  const { rango, division } = rangoDe(puntuacion);
  return { puntuacion, rango, division, calibrando: j.partidas < CALIBRACION ? j.partidas : null, leyenda: false };
}

export interface FilaPuntuacion { puntuacion: number; margen: number; volatilidad: number; partidas: number; ultima: string }
export interface FilaSetupPuntuado { setup: string; nivel: number; puntuacion: number; margen: number; volatilidad: number; partidas: number }
interface FilaMes { gan_vistos: number; gan_cogidos: number; perd_vistos: number; perd_evitados: number; decisiones: number; alcanzado: string }

export const jugadorDe = (f: FilaPuntuacion | null): Jugador => f
  ? { glicko: { puntuacion: f.puntuacion, margen: f.margen, volatilidad: f.volatilidad }, partidas: f.partidas, ultima: Date.parse(f.ultima) }
  : JUGADOR_INICIAL;
export const setupDeFila = (f: FilaSetupPuntuado): SetupJugado =>
  ({ glicko: { puntuacion: f.puntuacion, margen: f.margen, volatilidad: f.volatilidad }, partidas: f.partidas });
const lista = (n: number) => Array.from({ length: n }, () => "?").join(", ");
/** De `n` en `n`: los lotes de filas de una sentencia, sin pasar de los 100 parámetros de D1. */
const trozos = <T>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const MAX_PARAMETROS = 100;

/** Una respuesta pendiente leída, con la fecha de su reto si es del reto diario (para su semana). */
interface Leida extends Pendiente { diario: string | null }
/** Lo que hace falta para puntuar las pendientes de un usuario, leído en dos viajes a D1. */
interface Leido { pendientes: Leida[]; jugador: Jugador; setups: Map<string, SetupJugado>; puntuados: Set<string>; mes: string;
  delMes: MesAciertos | undefined }

async function leer(db: D1Database, usuarioId: string, ahora: number): Promise<Leido | null> {
  // las reveladas: entrenamiento y fondeo al responder; examen y reto diario, con la sesión ya terminada. Por el índice
  // parcial: sin él, SQLite prefiere (usuario, creada) y recorre desde la más antigua todas las ya puntuadas
  const { results } = await db.prepare(
    `SELECT ${COLUMNAS_DECISION}, s.tipo, dj.fecha AS diario FROM respuestas r INDEXED BY respuestas_pendientes
     JOIN sesiones s ON s.id = r.sesion JOIN setups st ON st.id = r.setup LEFT JOIN diarios_jugados dj ON dj.sesion = r.sesion
     WHERE r.usuario = ? AND r.puntua IS NULL AND (s.tipo IN ('entrenamiento', 'fondeo') OR s.estado = 'terminada')
     ORDER BY r.creada, r.id LIMIT ${MAX_PENDIENTES}`,
  ).bind(usuarioId).all<FilaDecision & { tipo: TipoSesion; diario: string | null }>();
  if (results.length === 0) return null;
  const ids = [...new Set(results.map((f) => f.setup))];
  const mes = periodoDe("mes", ahora).clave;
  const [usuario, setups, puntuados, delMes] = await db.batch([
    db.prepare("SELECT puntuacion, margen, volatilidad, partidas, ultima FROM puntuaciones WHERE usuario = ?").bind(usuarioId),
    db.prepare(`SELECT setup, nivel, puntuacion, margen, volatilidad, partidas FROM puntuaciones_setups WHERE setup IN (${lista(ids.length)})`)
      .bind(...ids),
    // también los que llegaron en una fusión (0): ese setup ya no puntúa aunque Entrenar lo vuelva a sacar (spec §18)
    db.prepare(`SELECT DISTINCT setup FROM respuestas WHERE usuario = ? AND puntua IS NOT NULL AND setup IN (${lista(ids.length)})`)
      .bind(usuarioId, ...ids),
    db.prepare("SELECT gan_vistos, gan_cogidos, perd_vistos, perd_evitados, decisiones, alcanzado FROM aciertos_mes WHERE usuario = ? AND mes = ?")
      .bind(usuarioId, mes),
  ]);
  const filaUsuario = (usuario.results[0] as FilaPuntuacion | undefined) ?? null;
  const filaMes = delMes.results[0] as FilaMes | undefined;
  return {
    pendientes: results.map((f) => ({ tipo: f.tipo, d: aDecision(f), diario: f.tipo === "diario" ? f.diario : null })),
    jugador: jugadorDe(filaUsuario),
    setups: new Map((setups.results as FilaSetupPuntuado[]).map((f) => [claveSetup(f.setup, f.nivel), setupDeFila(f)])),
    puntuados: new Set((puntuados.results as { setup: string }[]).map((f) => f.setup)),
    mes,
    delMes: filaMes && {
      conteo: { ganVistos: filaMes.gan_vistos, ganCogidos: filaMes.gan_cogidos, perdVistos: filaMes.perd_vistos,
                perdEvitados: filaMes.perd_evitados, decisiones: filaMes.decisiones },
      alcanzado: Date.parse(filaMes.alcanzado),
    },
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
  const ficha: Ficha = { jugador: l.jugador, puntuados: l.puntuados, dias: new Map(), meses: new Map(l.delMes ? [[l.mes, l.delMes]] : []) };
  const setups = new Map(l.setups);
  const jugadas = l.pendientes.map((p) => jugarPendiente(ficha, setups, p, ahora));
  const partidas = jugadas.filter((j) => j.puntua === 1);
  const nuevo = ficha.jugador;
  const cuando = iso(ahora);
  const g: Guarda = partidas.length
    ? { sql: "EXISTS (SELECT 1 FROM puntuaciones WHERE usuario = ? AND partidas = ? AND puntuacion = ? AND ultima = ?)",
        valores: [usuarioId, nuevo.partidas, nuevo.glicko.puntuacion, cuando] }
    : SIN_GUARDA;   // sin partidas solo hay «no puntúa», que sale de lo ya puntuado: no depende de este lote

  const sentencias: D1PreparedStatement[] = [];
  if (partidas.length) {
    sentencias.push(db.prepare(
      `INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (usuario) DO UPDATE SET puntuacion = excluded.puntuacion, margen = excluded.margen, volatilidad = excluded.volatilidad,
         partidas = excluded.partidas, ultima = excluded.ultima, alcanzado = excluded.alcanzado
       WHERE puntuaciones.partidas = ?`,
    ).bind(usuarioId, nuevo.glicko.puntuacion, nuevo.glicko.margen, nuevo.glicko.volatilidad, nuevo.partidas, cuando, cuando,
           l.jugador.partidas));   // 0 si no tenía fila: si otra la crea entretanto, choca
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
  if (partidas.length && resultados[0].meta.changes === 0) return null;   // otra petición del mismo usuario se adelantó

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

/** El conteo del mes, con su % equilibrado, con los totales ya sumados (lo leído más lo de este lote). */
function sentenciaMes(db: D1Database, usuarioId: string, mes: string, m: MesAciertos, g: Guarda): D1PreparedStatement {
  const c = m.conteo;
  return db.prepare(
    `INSERT INTO aciertos_mes (usuario, mes, gan_vistos, gan_cogidos, perd_vistos, perd_evitados, decisiones, pct, alcanzado)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${g.sql}
     ON CONFLICT (usuario, mes) DO UPDATE SET gan_vistos = excluded.gan_vistos, gan_cogidos = excluded.gan_cogidos,
       perd_vistos = excluded.perd_vistos, perd_evitados = excluded.perd_evitados, decisiones = excluded.decisiones,
       pct = excluded.pct, alcanzado = excluded.alcanzado`,
  ).bind(usuarioId, mes, c.ganVistos, c.ganCogidos, c.perdVistos, c.perdEvitados, c.decisiones, aciertoEquilibrado(c), iso(m.alcanzado),
         ...g.valores);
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
 * `cambio`: el de todas juntas, o null si no ha puntuado ninguna. Después rehace el total de la semana de cada reto
 * diario cuyas respuestas ha puntuado (lo del invitado que se registra; lo de uno fusionado llega ya como «no puntúa»)
 * y de los de `diarios` (las fechas del reto recién completado), haya puntuado algo o no.
 */
export async function puntuarPendientes(db: D1Database, usuario: { id: string; anonimo: boolean }, ahora: number,
                                        { diarios = [] }: { diarios?: readonly string[] } = {}): Promise<Resultado> {
  let resultado: Resultado = { porSetup: new Map(), cambio: null };
  if (usuario.anonimo) return resultado;
  const fechas = new Set(diarios);
  for (let intento = 0; intento < 2; intento++) {
    const leido = await leer(db, usuario.id, ahora);
    if (!leido) break;
    const escrito = await escribir(db, usuario.id, leido, ahora);
    if (escrito) {
      resultado = escrito;
      for (const p of leido.pendientes) if (p.diario) fechas.add(p.diario);
      break;
    }
  }   // si chocó dos veces con otra petición suya, lo pendiente sigue ahí para la siguiente
  if (fechas.size) await recalcularSemanasDiario(db, usuario.id, [...fechas], ahora);
  return resultado;
}

/**
 * El total de cada semana de esas fechas, rehecho desde cero con los retos diarios completados del usuario en ella (la
 * suma de R de cada uno y cuántos son): repetirlo no suma dos veces. `alcanzado` solo cambia si cambia el total. Los
 * que llegaron de un invitado fusionado no suman (spec del hito 8, §18).
 */
export async function recalcularSemanasDiario(db: D1Database, usuarioId: string, fechas: readonly string[], ahora: number): Promise<void> {
  const semanas = [...new Set(fechas.map(semanaDeFecha))].sort();
  if (semanas.length === 0) return;
  const { results } = await db.prepare(
    `SELECT dj.fecha AS diario, ${COLUMNAS_DECISION} FROM diarios_jugados dj
     JOIN respuestas r ON r.sesion = dj.sesion JOIN setups st ON st.id = r.setup
     WHERE dj.usuario = ? AND dj.completado IS NOT NULL AND dj.fusionado = 0 AND (${semanas.map(() => "dj.fecha BETWEEN ? AND ?").join(" OR ")})
     ORDER BY dj.fecha, r.id`,
  ).bind(usuarioId, ...semanas.flatMap((s) => [s, sumarDias(s, 6)])).all<FilaDecision & { diario: string }>();
  const porDiario = new Map<string, DecisionRevelada[]>();
  for (const f of results) {
    if (!porDiario.has(f.diario)) porDiario.set(f.diario, []);
    porDiario.get(f.diario)!.push(aDecision(f));
  }
  const filas = semanas.map((semana) => {
    const deLaSemana = [...porDiario].filter(([fecha]) => semanaDeFecha(fecha) === semana);
    const r = deLaSemana.reduce((suma, [, ds]) => suma + rTotalDiario(ds), 0);
    return { semana, r: Math.round(r * 1e6) / 1e6, retos: deLaSemana.length };   // redondeado: rehacerlo da el mismo número
  }).filter((f) => f.retos > 0);
  if (filas.length === 0) return;
  await db.batch(trozos(filas, MAX_PARAMETROS / 5).map((t) => db.prepare(
    `INSERT INTO diario_semanas (usuario, semana, r_total, retos, alcanzado) VALUES ${t.map(() => "(?, ?, ?, ?, ?)").join(", ")}
     ON CONFLICT (usuario, semana) DO UPDATE SET r_total = excluded.r_total, retos = excluded.retos,
       alcanzado = CASE WHEN diario_semanas.r_total = excluded.r_total THEN diario_semanas.alcanzado ELSE excluded.alcanzado END`,
  ).bind(...t.flatMap((f) => [usuarioId, f.semana, f.r, f.retos, iso(ahora)]))));
}

export async function vistaRango(db: D1Database, usuarioId: string): Promise<VistaRango> {
  const fila = await db.prepare("SELECT puntuacion, margen, volatilidad, partidas, ultima FROM puntuaciones WHERE usuario = ?")
    .bind(usuarioId).first<FilaPuntuacion>();
  return vistaDe(jugadorDe(fila));
}

/** La gráfica de la puntuación, un punto por día UTC (la de «Tu rango» y la del perfil público). */
export async function graficaDe(db: D1Database, usuarioId: string): Promise<{ fecha: string; puntuacion: number }[]> {
  const { results } = await db.prepare("SELECT fecha, puntuacion FROM puntuaciones_dias WHERE usuario = ? ORDER BY fecha").bind(usuarioId)
    .all<{ fecha: string; puntuacion: number }>();
  return results.map((d) => ({ fecha: d.fecha, puntuacion: Math.round(d.puntuacion) }));
}

/**
 * GET /api/yo/rango: la vista, la puntuación en que empieza el tramo de arriba (null en Maestro I) y la gráfica, un punto
 * por día UTC. Antes puntúa lo pendiente (lo del invitado recién registrado).
 */
export async function verRango(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  await puntuarPendientes(env.DB, usuario, Date.now());
  const [vista, grafica] = await Promise.all([vistaRango(env.DB, usuario.id), graficaDe(env.DB, usuario.id)]);
  const { siguiente } = rangoDe(vista.puntuacion);
  const leyenda = vista.calibrando === null && await esLeyenda(env.DB, usuario.id, vista.puntuacion);
  return json({ ...vista, leyenda, siguiente: siguiente === null ? null : Math.ceil(siguiente), grafica });
}
