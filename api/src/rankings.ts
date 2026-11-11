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
const CACHE_MS = 300_000;
const DIAS_ACTIVO = 30;
const DIA_MS = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** Lo que lee un ranking: la base de datos y si la caché va apagada (las pruebas la apagan con SIN_CACHE_RANKINGS). */
export type LectorRankings = Pick<Env, "DB" | "SIN_CACHE_RANKINGS">;

/**
 * Una clasificación guardada (auditoría del 2026-11-04, §3.3): las 100 primeras filas, cuántos visibles hay y el orden de
 * todos ellos ([cifra, alcanzado en ms, principio del id]), del que sale el puesto de cualquiera sin contar en la base de
 * datos. Se rehace como mucho cada 5 minutos, en D1 (la caché del Worker no funciona en *.workers.dev).
 */
interface Clasificacion { filas: FilaRanking[]; total: number; orden: [number, number, string][] }
const idCorto = (id: string | null) => (id ?? "").slice(0, 12);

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
  if (tipo === "puntuacion" && puesto <= LEYENDAS && esLeyendable(rangoDe(cifra).rango)) fila.leyenda = true;   // la que se enseña, como en «Tu rango»
  if (tipo === "torneo") Object.assign(fila, detalleTorneo(f), { estado: f.estado });
  return fila;
}

/**
 * La clasificación de un ranking y periodo: la guardada si tiene menos de 5 minutos; si no, la rehace una sola petición
 * (la que se queda la marca de «rehaciendo») y las demás siguen con la anterior mientras tanto. Así el coste de los
 * rankings, los perfiles y los puestos ya no crece con las vistas, solo con los jugadores cada 5 minutos.
 */
async function clasificacion(env: LectorRankings, tipo: TipoRanking, periodo: string | null, cerrado: boolean, ahora: number): Promise<Clasificacion> {
  const clave = `${tipo}/${periodo ?? "siempre"}/${cerrado ? "cerrado" : "abierto"}`;
  const conCache = env.SIN_CACHE_RANKINGS !== "1";
  if (conCache) {
    const guardada = await env.DB.prepare("SELECT generada, datos FROM clasificaciones WHERE clave = ?").bind(clave)
      .first<{ generada: string; datos: string }>();
    if (guardada && Date.parse(guardada.generada) > ahora - CACHE_MS) return JSON.parse(guardada.datos);
    if (guardada) {
      const marca = await env.DB.prepare("UPDATE clasificaciones SET generada = ? WHERE clave = ? AND generada = ?")
        .bind(iso(ahora), clave, guardada.generada).run();
      if (marca.meta.changes === 0) return JSON.parse(guardada.datos);   // otra petición la está rehaciendo
    }
  }
  const d = DEFINICIONES[tipo];
  const { donde, valores } = consulta(d, periodo, cerrado, ahora);
  const { results } = await env.DB.prepare(`SELECT x.usuario, u.apodo, u.oculto, ${d.orden} AS valor, x.alcanzado, ${d.extra} FROM ${d.desde(cerrado)}
                    WHERE ${donde} AND ${visible(cerrado)} ORDER BY ${d.orden} DESC, x.alcanzado ASC`).bind(...valores).all<FilaLeida>();
  const nueva: Clasificacion = {
    filas: results.slice(0, LISTA).map((f, i) => aFila(tipo, d, f, i + 1)),
    total: results.length,
    orden: results.map((f) => [f.valor, Date.parse(f.alcanzado), idCorto(f.usuario)]),
  };
  if (conCache) {
    // si no se puede guardar (p. ej., con decenas de miles de jugadores pasa del máximo de una fila de D1, 2 MB), la
    // clasificación sale igual, sin caché: mejor lenta que un 500 en rankings, perfiles y el Competitivo (revisión final)
    try {
      await env.DB.prepare(`INSERT INTO clasificaciones (clave, generada, datos) VALUES (?, ?, ?)
                            ON CONFLICT (clave) DO UPDATE SET generada = excluded.generada, datos = excluded.datos`)
        .bind(clave, iso(ahora), JSON.stringify(nueva)).run();
    } catch (e) {
      console.warn(JSON.stringify({ evento: "clasificacion_sin_guardar", clave, jugadores: nueva.total, error: String(e) }));
    }
  }
  return nueva;
}

/**
 * Cuántos visibles de la clasificación van delante de esa cifra (mayor, o igual y alcanzada antes), sin contar tu propia
 * entrada: la guardada puede ser de antes de tu última jugada.
 */
function delanteEn(c: Clasificacion, valor: number, alcanzado: number, usuarioId: string): number {
  const delante = (e: [number, number, string]) => e[0] > valor || (e[0] === valor && e[1] < alcanzado);
  let [bajo, alto] = [0, c.orden.length];
  while (bajo < alto) {   // el orden va de mayor a menor: los de delante, todos al principio
    const medio = (bajo + alto) >> 1;
    if (delante(c.orden[medio])) bajo = medio + 1;
    else alto = medio;
  }
  const yo = idCorto(usuarioId);
  const propia = c.orden.findIndex((e) => e[2] === yo);
  return propia !== -1 && propia < bajo ? bajo - 1 : bajo;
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
async function tuFila(env: LectorRankings, tipo: TipoRanking, periodo: string | null, cerrado: boolean, c: Clasificacion, usuarioId: string,
                      ahora: number): Promise<TuFila> {
  const d = DEFINICIONES[tipo];
  const { total } = c;
  const propia = await env.DB.prepare(
    `SELECT x.usuario, u.apodo, u.oculto, ${d.orden} AS valor, x.alcanzado, ${d.extra} FROM ${d.desde(cerrado)}
     WHERE x.usuario = ?${d.columnaPeriodo ? ` AND ${d.columnaPeriodo} = ?` : ""}`,
  ).bind(usuarioId, ...(d.columnaPeriodo ? [periodo] : [])).first<FilaLeida>();
  if (!propia) return { puesto: null, total, cifra: null, ...sinFila(tipo, cerrado) };
  const cifra = d.cifra(propia.valor);
  const detalle = tipo === "torneo" ? detalleTorneo(propia) : {};
  const falta = loQueFalta(tipo, propia, cerrado, ahora);
  if (falta) return { puesto: null, total, cifra, ...falta, ...detalle };
  const motivo: TuFila["motivo"] = propia.apodo === null ? "sin_apodo" : propia.oculto === 1 ? "oculto" : null;
  // tu fila, al día; los de delante, de la clasificación guardada (auditoría del 2026-11-04, §3.3.3)
  const puesto = delanteEn(c, propia.valor, Date.parse(propia.alcanzado), usuarioId) + 1;
  // el total puede ser de hasta hace 5 minutos: nunca menos que tu puesto
  return { puesto, total: Math.max(total + (motivo === null ? 0 : 1), puesto), cifra, motivo, ...detalle };
}

/** Tu fila en un ranking y periodo (el perfil público y el estado del torneo la usan con el periodo actual). */
export async function posicionEn(env: LectorRankings, tipo: TipoRanking, periodo: string | null, usuarioId: string, ahora = Date.now()): Promise<TuFila> {
  const d = DEFINICIONES[tipo];
  const cerrado = d.periodo !== null && periodo !== periodoDe(d.periodo, ahora).clave;
  return tuFila(env, tipo, periodo, cerrado, await clasificacion(env, tipo, periodo, cerrado, ahora), usuarioId, ahora);
}

/** Si una puntuación es Leyenda: de los 10 primeros visibles del ranking de puntuación, y al menos Experto. */
export async function esLeyenda(env: LectorRankings, usuarioId: string, puntuacion: number): Promise<boolean> {
  if (!esLeyendable(rangoDe(puntuacion).rango)) return false;
  const tu = await posicionEn(env, "puntuacion", periodoActual("puntuacion"), usuarioId);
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
  const c = await clasificacion(env, t, clave, cerrado, ahora);
  const tu = await tuFila(env, t, clave, cerrado, c, usuario.id, ahora);
  const ranking: Ranking = { tipo: t, periodo: clave, cierra, filas: c.filas, tu };
  return json(ranking);
}

/** GET /api/rankings/:tipo/yo?periodo=: solo tu fila, sin la lista (Inicio la pide para el competitivo). */
export async function verMiFila(env: Env, usuario: Usuario, tipo: string, periodo: string | null): Promise<Response> {
  const ahora = Date.now();
  const { t, clave, cierra } = pedido(usuario, tipo, periodo, ahora);
  const fila: MiFila = { tipo: t, periodo: clave, cierra, tu: await posicionEn(env, t, clave, usuario.id, ahora) };
  return json(fila);
}
