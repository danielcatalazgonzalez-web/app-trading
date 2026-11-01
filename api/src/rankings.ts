/**
 * Los tres rankings (spec del hito 8, §5; el del reto diario se quitó, spec del 2026-10-29, §4.5): los 100 primeros y tu
 * fila. Solo salen los registrados con apodo que no se ocultan y que cumplen los requisitos; los demás no cuentan en el
 * puesto ni en el total de nadie. Los periodos cerrados no se congelan: se leen de los mismos totales, y una fila sin
 * dueño es una «Cuenta borrada».
 */
import {
  CALIBRACION, CAPITAL_TORNEO, DIAS_MINIMOS_TORNEO, LEYENDAS, MIN_DECISIONES_ACIERTOS, SETUPS_MINIMOS_TORNEO,
  type TipoPeriodo, esLeyendable, pctFinal, periodoAnterior, periodoDe, periodoDeClave, rangoDe,
} from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json } from "./http";

export type TipoRanking = "puntuacion" | "torneo" | "aciertos";
export const TIPOS_RANKING: readonly TipoRanking[] = ["puntuacion", "torneo", "aciertos"];
type EstadoTorneo = "en_curso" | "terminada" | "perdida";
/** Lo propio de una fila del competitivo (spec del hito 8, §17): la cifra son los puntos, y aquí va de dónde salen. */
export interface DetalleTorneo { pct: number; caida: number; dias: number; setups: number }
export interface FilaRanking extends Partial<DetalleTorneo> {
  puesto: number; apodo: string | null; cifra: number; leyenda?: boolean; estado?: EstadoTorneo;
}
export interface TuFila extends Partial<DetalleTorneo> {
  puesto: number | null; total: number; cifra: number | null;
  motivo: null | "sin_apodo" | "oculto" | "calibrando" | "inactivo" | "no_clasificado" | "faltan_decisiones" | "sin_participar" | "perdida";
  falta?: number;   // decisiones o partidas que faltan
}
export interface Ranking { tipo: TipoRanking; periodo: string | null; cierra: string | null; filas: FilaRanking[]; tu: TuFila }
export type MiFila = Omit<Ranking, "filas">;

const LISTA = 100;
const CACHE_SEGUNDOS = 300;
const DIAS_ACTIVO = 30;
const DIA_MS = 86_400_000;

/** Cómo se lee cada ranking: su tabla (alias `x`), la columna del periodo, la cifra que ordena y los requisitos. */
interface Definicion {
  periodo: TipoPeriodo | null;
  desde: (cerrado: boolean) => string;   // FROM … x LEFT JOIN usuarios u
  columnaPeriodo: string | null;
  orden: string;                 // la cifra guardada (de mayor a menor)
  requisito: (cerrado: boolean) => string;
  extra: string;                 // columnas propias del tipo
  cifra: (valor: number) => number;
}

const DEFINICIONES: Record<TipoRanking, Definicion> = {
  // por temporada (spec del hito 9, §5.4): la actual, en vivo; una cerrada, tal como acabó (lo guardado al cerrarla)
  puntuacion: {
    periodo: "temporada",
    desde: (cerrado) => (cerrado ? "temporadas_rango x LEFT JOIN usuarios u ON u.id = x.usuario" : "puntuaciones x JOIN usuarios u ON u.id = x.usuario"),
    columnaPeriodo: "x.temporada", orden: "x.puntuacion",
    requisito: (cerrado) => `x.partidas >= ${CALIBRACION}${cerrado ? "" : " AND x.ultima >= ?hace"}`, extra: "x.partidas, x.ultima", cifra: Math.round,
  },
  // mientras dura la temporada sale todo el que sigue en pie; al cerrar, solo quien llegó a 50 setups en 10 días
  torneo: {
    periodo: "temporada", desde: () => "torneos_fondeo x LEFT JOIN usuarios u ON u.id = x.usuario", columnaPeriodo: "x.temporada", orden: "x.puntos",
    requisito: (cerrado) => `x.estado IN ('en_curso', 'terminada')${cerrado ? ` AND x.dias >= ${DIAS_MINIMOS_TORNEO} AND x.setups >= ${SETUPS_MINIMOS_TORNEO}` : ""}`,
    extra: "x.dias, x.estado, x.setups, x.saldo, x.caida", cifra: (v) => v,
  },
  aciertos: {
    periodo: "mes", desde: () => "aciertos_mes x LEFT JOIN usuarios u ON u.id = x.usuario", columnaPeriodo: "x.mes", orden: "x.pct",
    // las decisiones de examen del mes (spec del 2026-10-29, §4.4)
    requisito: () => `x.pct IS NOT NULL AND x.decisiones >= ${MIN_DECISIONES_ACIERTOS}`, extra: "x.decisiones", cifra: (v) => v,
  },
};

interface FilaLeida {
  usuario: string | null; apodo: string | null; oculto: number | null; valor: number; alcanzado: string;
  partidas?: number; ultima?: string; dias?: number; estado?: EstadoTorneo; setups?: number; saldo?: number; caida?: number;
  decisiones?: number;
}

const detalleTorneo = (f: FilaLeida): DetalleTorneo =>
  ({ pct: pctFinal(f.saldo ?? 0, CAPITAL_TORNEO * 100), caida: f.caida ?? 0, dias: f.dias ?? 0, setups: f.setups ?? 0 });

/** Quién sale: con apodo y sin ocultarse; en un periodo cerrado, también las cuentas borradas. */
const visible = (cerrado: boolean) => `((u.apodo IS NOT NULL AND u.oculto = 0)${cerrado ? " OR x.usuario IS NULL" : ""})`;

interface Consulta { donde: string; valores: unknown[] }

/** El WHERE común: el periodo y los requisitos, con los parámetros en orden (?hace se sustituye por un parámetro). */
function consulta(d: Definicion, periodo: string | null, cerrado: boolean, ahora: number): Consulta {
  const partes: string[] = [];
  const valores: unknown[] = [];
  if (d.columnaPeriodo) {
    partes.push(`${d.columnaPeriodo} = ?`);
    valores.push(periodo);
  }
  const requisito = d.requisito(cerrado);
  if (requisito.includes("?hace")) valores.push(new Date(ahora - DIAS_ACTIVO * DIA_MS).toISOString());
  partes.push(requisito.replace("?hace", "?"));
  return { donde: partes.join(" AND "), valores };
}

/** El periodo que se pide («actual» o «anterior») y si ya cerró. */
function periodoPedido(d: Definicion, cual: "actual" | "anterior", ahora: number): { clave: string | null; cierra: string | null; cerrado: boolean } {
  if (!d.periodo) {
    if (cual === "anterior") throw new ErrorHttp(400, "peticion", "Este ranking no tiene periodo anterior");
    return { clave: null, cierra: null, cerrado: false };
  }
  const actual = periodoDe(d.periodo, ahora).clave;
  const clave = cual === "actual" ? actual : periodoAnterior(d.periodo, actual);
  return { clave, cierra: new Date(periodoDeClave(d.periodo, clave).fin).toISOString(), cerrado: cual === "anterior" };
}

function aFila(tipo: TipoRanking, d: Definicion, f: FilaLeida, puesto: number): FilaRanking {
  const cifra = d.cifra(f.valor);
  const fila: FilaRanking = { puesto, apodo: f.usuario === null ? null : f.apodo, cifra };
  if (tipo === "puntuacion" && puesto <= LEYENDAS && esLeyendable(rangoDe(f.valor).rango)) fila.leyenda = true;
  if (tipo === "torneo") Object.assign(fila, detalleTorneo(f), { estado: f.estado });
  return fila;
}

/** La lista de los 100 primeros y el total de visibles, de la caché del Worker si es reciente (decisión 7 del plan). */
async function lista(env: Env, tipo: TipoRanking, periodo: string | null, cerrado: boolean, ahora: number): Promise<{ filas: FilaRanking[]; total: number }> {
  const clave = new Request(`https://rankings.interno/${tipo}/${periodo ?? "siempre"}/${cerrado ? "cerrado" : "abierto"}`);
  const conCache = env.SIN_CACHE_RANKINGS !== "1";
  if (conCache) {
    const guardada = await caches.default.match(clave);
    if (guardada) return guardada.json();
  }
  const d = DEFINICIONES[tipo];
  const { donde, valores } = consulta(d, periodo, cerrado, ahora);
  const [filas, cuenta] = await env.DB.batch<FilaLeida | { n: number }>([
    env.DB.prepare(`SELECT x.usuario, u.apodo, u.oculto, ${d.orden} AS valor, x.alcanzado, ${d.extra} FROM ${d.desde(cerrado)}
                    WHERE ${donde} AND ${visible(cerrado)} ORDER BY ${d.orden} DESC, x.alcanzado ASC LIMIT ${LISTA}`).bind(...valores),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM ${d.desde(cerrado)} WHERE ${donde} AND ${visible(cerrado)}`).bind(...valores),
  ]);
  const resultado = {
    filas: (filas.results as FilaLeida[]).map((f, i) => aFila(tipo, d, f, i + 1)),
    total: (cuenta.results[0] as { n: number } | undefined)?.n ?? 0,
  };
  if (conCache) {
    await caches.default.put(clave, new Response(JSON.stringify(resultado),
      { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SEGUNDOS}` } }));
  }
  return resultado;
}

/** Lo que le falta a una fila propia para clasificar (null si cumple). */
function loQueFalta(tipo: TipoRanking, f: FilaLeida, cerrado: boolean, ahora: number): Pick<TuFila, "motivo" | "falta"> | null {
  switch (tipo) {
    case "puntuacion":
      if ((f.partidas ?? 0) < CALIBRACION) return { motivo: "calibrando", falta: CALIBRACION - (f.partidas ?? 0) };
      if (!cerrado && Date.parse(f.ultima ?? "") < ahora - DIAS_ACTIVO * DIA_MS) return { motivo: "inactivo" };
      return null;
    case "torneo":
      if (f.estado === "perdida") return { motivo: "perdida" };
      if (cerrado && ((f.dias ?? 0) < DIAS_MINIMOS_TORNEO || (f.setups ?? 0) < SETUPS_MINIMOS_TORNEO)) return { motivo: "no_clasificado" };
      return null;
    case "aciertos": {
      const falta = MIN_DECISIONES_ACIERTOS - (f.decisiones ?? 0);
      return falta > 0 ? { motivo: "faltan_decisiones", falta } : null;
    }
  }
}

/** Tu fila cuando no tienes ninguna: en una temporada de Puntuación ya cerrada, es que no jugaste en ella. */
function sinFila(tipo: TipoRanking, cerrado: boolean): Pick<TuFila, "motivo" | "falta"> {
  if (tipo === "puntuacion") return cerrado ? { motivo: "sin_participar" } : { motivo: "calibrando", falta: CALIBRACION };
  return tipo === "torneo" ? { motivo: "sin_participar" } : { motivo: "faltan_decisiones", falta: MIN_DECISIONES_ACIERTOS };
}

/**
 * Tu fila: el puesto es 1 + los visibles que van delante (cifra mayor, o igual y alcanzada antes); el total, los visibles
 * más tú si no lo eres pero cumples. Sin apodo u oculto, el puesto es el que tendrías.
 */
async function tuFila(db: D1Database, tipo: TipoRanking, periodo: string | null, cerrado: boolean, total: number, usuarioId: string,
                      ahora: number): Promise<TuFila> {
  const d = DEFINICIONES[tipo];
  const propia = await db.prepare(
    `SELECT x.usuario, u.apodo, u.oculto, ${d.orden} AS valor, x.alcanzado, ${d.extra} FROM ${d.desde(cerrado)}
     WHERE x.usuario = ?${d.columnaPeriodo ? ` AND ${d.columnaPeriodo} = ?` : ""}`,
  ).bind(usuarioId, ...(d.columnaPeriodo ? [periodo] : [])).first<FilaLeida>();
  if (!propia) return { puesto: null, total, cifra: null, ...sinFila(tipo, cerrado) };
  const cifra = d.cifra(propia.valor);
  const detalle = tipo === "torneo" ? detalleTorneo(propia) : {};
  const falta = loQueFalta(tipo, propia, cerrado, ahora);
  if (falta) return { puesto: null, total, cifra, ...falta, ...detalle };
  const { donde, valores } = consulta(d, periodo, cerrado, ahora);
  const delante = await db.prepare(
    `SELECT COUNT(*) AS n FROM ${d.desde(cerrado)} WHERE ${donde} AND ${visible(cerrado)}
       AND (${d.orden} > ? OR (${d.orden} = ? AND x.alcanzado < ?)) AND (x.usuario IS NULL OR x.usuario != ?)`,
  ).bind(...valores, propia.valor, propia.valor, propia.alcanzado, usuarioId).first<{ n: number }>();
  const motivo: TuFila["motivo"] = propia.apodo === null ? "sin_apodo" : propia.oculto === 1 ? "oculto" : null;
  const puesto = (delante?.n ?? 0) + 1;
  // el total de la lista puede venir de la caché (hasta 5 minutos): nunca menos que tu puesto
  return { puesto, total: Math.max(total + (motivo === null ? 0 : 1), puesto), cifra, motivo, ...detalle };
}

/** Tu fila en un ranking y periodo (el perfil público y el estado del torneo la usan con el periodo actual). */
export async function posicionEn(db: D1Database, tipo: TipoRanking, periodo: string | null, usuarioId: string, ahora = Date.now()): Promise<TuFila> {
  const d = DEFINICIONES[tipo];
  const cerrado = d.periodo !== null && periodo !== periodoDe(d.periodo, ahora).clave;
  const { donde, valores } = consulta(d, periodo, cerrado, ahora);
  const cuenta = await db.prepare(`SELECT COUNT(*) AS n FROM ${d.desde(cerrado)} WHERE ${donde} AND ${visible(cerrado)}`).bind(...valores).first<{ n: number }>();
  return tuFila(db, tipo, periodo, cerrado, cuenta?.n ?? 0, usuarioId, ahora);
}

/** Si una puntuación es Leyenda: de los 10 primeros visibles del ranking de puntuación, y al menos Experto. */
export async function esLeyenda(db: D1Database, usuarioId: string, puntuacion: number): Promise<boolean> {
  if (!esLeyendable(rangoDe(puntuacion).rango)) return false;
  const tu = await posicionEn(db, "puntuacion", periodoActual("puntuacion"), usuarioId);
  return tu.motivo === null && tu.puesto !== null && tu.puesto <= LEYENDAS;
}

/** El periodo actual de un ranking (la clave que guarda la tabla), o null en el de puntuación. */
export function periodoActual(tipo: TipoRanking, ahora = Date.now()): string | null {
  const p = DEFINICIONES[tipo].periodo;
  return p ? periodoDe(p, ahora).clave : null;
}

/** El tipo y el periodo que se piden, comprobados («actual» si no se dice). */
function pedido(usuario: Usuario, tipo: string, periodo: string | null, ahora: number) {
  exigirRegistrado(usuario);
  if (!(TIPOS_RANKING as readonly string[]).includes(tipo) || (periodo !== null && periodo !== "actual" && periodo !== "anterior")) {
    throw new ErrorHttp(400, "peticion", "Petición no válida");
  }
  const t = tipo as TipoRanking;
  return { t, ...periodoPedido(DEFINICIONES[t], periodo === "anterior" ? "anterior" : "actual", ahora) };
}

/** GET /api/rankings/:tipo?periodo=actual|anterior: solo registrados. */
export async function verRanking(env: Env, usuario: Usuario, tipo: string, periodo: string | null): Promise<Response> {
  const ahora = Date.now();
  const { t, clave, cierra, cerrado } = pedido(usuario, tipo, periodo, ahora);
  const { filas, total } = await lista(env, t, clave, cerrado, ahora);
  const tu = await tuFila(env.DB, t, clave, cerrado, total, usuario.id, ahora);
  const ranking: Ranking = { tipo: t, periodo: clave, cierra, filas, tu };
  return json(ranking);
}

/** GET /api/rankings/:tipo/yo?periodo=: solo tu fila, sin la lista (Inicio la pide para el competitivo). */
export async function verMiFila(env: Env, usuario: Usuario, tipo: string, periodo: string | null): Promise<Response> {
  const ahora = Date.now();
  const { t, clave, cierra } = pedido(usuario, tipo, periodo, ahora);
  const fila: MiFila = { tipo: t, periodo: clave, cierra, tu: await posicionEn(env.DB, t, clave, usuario.id, ahora) };
  return json(fila);
}
