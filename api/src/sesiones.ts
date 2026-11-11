import { z } from "zod";
import { contarRespondidas, tamanoPermitido } from "./acceso";
import { crearExamen } from "./examenes";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";

export const MAX_CANDIDATOS = 90;   // D1 admite hasta 100 parámetros por consulta
export const VENTANA = 1000;        // filas del índice que se miran como mucho en cada tramo, pidan lo que pidan los filtros
export const MAX_SESIONES_HORA = 20;
export const MAX_SESIONES_DIA = 100;   // cada sesión gasta unas 23 escrituras
const FILAS_POR_INSERT = 33;   // 3 parámetros por fila: 99 (D1 admite 100 por consulta)
const FILAS_POR_INSERT_CONDICIONADO = 32;   // 96, más el de la condición
/** Las sesiones de Entrenar abiertas más recientes cuyos setups no salen en el examen, el reto ni el duelo. */
export const SESIONES_ENTRENAR_RESERVADAS = 10;
const iso = (ms: number) => new Date(ms).toISOString();

/**
 * La lista de setups de una sesión, de 33 filas por sentencia: un examen de 100 son 4 sentencias del lote y no 100, que
 * cada una cuenta como una consulta y D1 admite unas 50 por petición (auditoría del 2026-10-28, §3.6). Con `condicionada`,
 * cada sentencia solo guarda si la sesión ya existe: va en el mismo lote que un INSERT de la sesión que puede no hacerse
 * (el de los topes, auditoría del 2026-11-04, §3.2.5).
 */
export function sentenciasSesionSetups(db: D1Database, sesion: string, setups: readonly string[], condicionada = false): D1PreparedStatement[] {
  const sentencias: D1PreparedStatement[] = [];
  const porSentencia = condicionada ? FILAS_POR_INSERT_CONDICIONADO : FILAS_POR_INSERT;
  for (let i = 0; i < setups.length; i += porSentencia) {
    const trozo = setups.slice(i, i + porSentencia);
    const filas = trozo.map(() => "(?, ?, ?)").join(", ");
    const valores = trozo.flatMap((setup, k) => [sesion, setup, i + k]);
    sentencias.push(condicionada
      ? db.prepare(`INSERT INTO sesion_setups (sesion, setup, orden) SELECT column1, column2, column3 FROM (VALUES ${filas})
                    WHERE EXISTS (SELECT 1 FROM sesiones WHERE id = ?)`).bind(...valores, sesion)
      : db.prepare(`INSERT INTO sesion_setups (sesion, setup, orden) VALUES ${filas}`).bind(...valores));
  }
  return sentencias;
}

const lista = <T extends [string, ...string[]]>(valores: T) => z.array(z.enum(valores)).max(10).optional();
const FiltrosEsquema = z.strictObject({
  activos: z.array(z.string().regex(/^[a-z0-9]{3,12}$/)).max(30).optional(),
  estilos: lista(["intradia", "swing"]),
  estrategias: z.array(z.string().regex(/^[a-z_]{3,30}$/)).max(10).optional(),
  dificultades: lista(["facil", "media", "dificil"]),
  tendencias: lista(["alcista", "bajista", "rango"]),
  volatilidades: lista(["baja", "normal", "alta"]),
  sesiones: lista(["asia", "londres", "nueva_york", "cierre"]),
});
export type Filtros = z.infer<typeof FiltrosEsquema>;

const Nivel = z.union([z.literal(1), z.literal(2)]);
const PeticionSesion = z.discriminatedUnion("tipo", [
  z.strictObject({
    tipo: z.literal("entrenamiento"),
    nivel: Nivel,
    tamano: z.number().int().min(1).max(50).default(20),
    filtros: FiltrosEsquema.default({}),
  }),
  // el examen es igual para todos: ni nivel, ni tamaño, ni filtros (spec del 2026-10-29, §4.3)
  z.strictObject({ tipo: z.literal("examen") }),
]);

const COLUMNAS: Record<keyof Filtros, string> = {
  activos: "activo", estilos: "estilo", estrategias: "estrategia", dificultades: "dificultad",
  tendencias: "tendencia", volatilidades: "volatilidad", sesiones: "sesion",
};

/** Filas del índice que mira cada activo en un tramo cuando los filtros eligen activos (spec del hito 10, §8 bis). */
export const porActivo = (k: number, ventana = VENTANA) => Math.ceil(ventana / k);

/** Distancia desde el punto de partida, dando la vuelta al final: ordena juntos los tramos de varios activos. */
export const distanciaDesde = (inicio: number) => (azar: number) => (azar - inicio + 2 ** 31) % 2 ** 31;

/** Condiciones SQL de los filtros (salvo los activos, si se recorren aparte) y sus valores. */
function condicionesSql(filtros: Filtros, conActivos: boolean): { sql: string; valores: string[] } {
  const condiciones: string[] = [];
  const valores: string[] = [];
  for (const [clave, columna] of Object.entries(COLUMNAS) as [keyof Filtros, string][]) {
    const elegidos = filtros[clave];
    if (elegidos?.length && (conActivos || clave !== "activos")) {
      condiciones.push(` AND ${columna} IN (${elegidos.map(() => "?").join(", ")})`);
      valores.push(...elegidos);
    }
  }
  return { sql: condiciones.join(""), valores };
}

type Candidatos = { candidatos: string[]; filasLeidas: number };

/** Sin filtro de activos: tramos del índice (reserva, azar), como en el hito 2. */
async function candidatosGenerales(db: D1Database, filtros: Filtros, limite: number, inicio: number): Promise<Candidatos> {
  const { sql, valores } = condicionesSql(filtros, true);
  // La subconsulta con LIMIT no se funde con la de fuera: primero se corta la ventana y después se filtra.
  const tramo = (operador: ">=" | "<", cuantos: number) => db.prepare(
    `SELECT id FROM (
       SELECT id, activo, estilo, estrategia, tendencia, volatilidad, sesion, dificultad, azar
       FROM setups INDEXED BY setups_azar WHERE reserva = 0 AND azar ${operador} ? ORDER BY azar LIMIT ${VENTANA}
     ) WHERE 1 = 1${sql} ORDER BY azar LIMIT ?`,
  ).bind(inicio, ...valores, cuantos).all<{ id: string }>();

  const primero = await tramo(">=", limite);
  let filas = primero.results;
  let filasLeidas = primero.meta.rows_read ?? 0;
  if (filas.length < limite) {   // no bastó con el primer tramo: se da la vuelta desde el principio
    const segundo = await tramo("<", limite - filas.length);
    filas = filas.concat(segundo.results);
    filasLeidas += segundo.meta.rows_read ?? 0;
  }
  return { candidatos: filas.map((f) => f.id), filasLeidas };
}

/**
 * Con filtro de activos: el tramo recorre el índice (reserva, activo, azar) de cada activo elegido, VENTANA filas
 * repartidas entre ellos, en una sola llamada a D1. Así un filtro estrecho no deja la sesión corta con muchos activos.
 */
async function candidatosPorActivo(db: D1Database, filtros: Filtros, limite: number, inicio: number): Promise<Candidatos> {
  const activos = [...new Set(filtros.activos)];
  const { sql, valores } = condicionesSql(filtros, false);
  const cada = porActivo(activos.length);
  const tramo = async (operador: ">=" | "<") => {
    const respuestas = await db.batch<{ id: string; azar: number }>(activos.map((activo) => db.prepare(
      `SELECT id, azar FROM (
         SELECT id, estilo, estrategia, tendencia, volatilidad, sesion, dificultad, azar
         FROM setups INDEXED BY setups_activo_azar WHERE reserva = 0 AND activo = ? AND azar ${operador} ?
         ORDER BY azar LIMIT ${cada}
       ) WHERE 1 = 1${sql} ORDER BY azar LIMIT ?`,
    ).bind(activo, inicio, ...valores, limite)));
    return {
      filas: respuestas.flatMap((r) => r.results),
      leidas: respuestas.reduce((n, r) => n + (r.meta.rows_read ?? 0), 0),
    };
  };
  const primero = await tramo(">=");
  let filas = primero.filas;
  let filasLeidas = primero.leidas;
  if (filas.length < limite) {   // no bastó: se da la vuelta desde el principio en cada activo
    const segundo = await tramo("<");
    filas = filas.concat(segundo.filas);
    filasLeidas += segundo.leidas;
  }
  const distancia = distanciaDesde(inicio);
  filas.sort((a, b) => distancia(a.azar) - distancia(b.azar));
  return { candidatos: filas.slice(0, limite).map((f) => f.id), filasLeidas };
}

/**
 * Hasta `tamano` setups que cumplan los filtros, nunca de la reserva, empezando en un punto al azar del
 * índice y dando prioridad a los que el usuario no ha respondido.
 * Cada tramo mira como mucho VENTANA filas del índice: con filtros muy estrechos la sesión sale más corta
 * (o vacía), pero una petición nunca recorre todo el catálogo.
 */
/**
 * Los setups del examen y del reto abiertos del usuario (spec del hito 7, §6): Entrenar, el examen y el reto nunca
 * los sacan, así nadie ve cómo acaba uno que todavía tiene por delante. Como mucho hay un examen y un reto abiertos
 * (unas 150 filas), así que se piden todos en una sola consulta en vez de una por cada trozo de candidatos.
 */
export async function setupsAbiertos(db: D1Database, usuarioId: string): Promise<Set<string>> {
  const { results } = await db.prepare(SQL_ABIERTOS).bind(usuarioId).all<{ setup: string }>();
  return new Set(results.map((r) => r.setup));
}
const SQL_ABIERTOS = `SELECT ss.setup FROM sesiones s JOIN sesion_setups ss ON ss.sesion = s.id
  WHERE s.usuario = ? AND s.tipo IN ('examen', 'fondeo', 'duelo') AND s.estado = 'en_curso'`;   // un duelo abierto, tampoco (hito 9, §8)

/**
 * Lo que no pueden sacar el examen, el reto (libre o Competitivo) ni el duelo (auditoría del 2026-11-04, §3.2.1): lo de
 * `setupsAbiertos` y, además, lo que el usuario tiene sin contestar en sus sesiones de Entrenar abiertas, que si no podría
 * mirar allí antes de jugarlo. Las de Entrenar no se cierran nunca, así que se miran las 10 más recientes (unas 500 filas
 * como mucho): la app tiene 5 a medias por dispositivo, y lo que quede más atrás no se puede mirar igualmente, porque
 * Entrenar no deja contestar un setup reservado en otra sesión abierta (`reservadosEnOtras`).
 */
export async function setupsReservados(db: D1Database, usuarioId: string): Promise<Set<string>> {
  const [abiertos, entrenar] = await db.batch<{ setup: string }>([
    db.prepare(SQL_ABIERTOS).bind(usuarioId),
    db.prepare(
      `SELECT ss.setup FROM (SELECT id FROM sesiones INDEXED BY sesiones_usuario_fecha
                             WHERE usuario = ? AND tipo = 'entrenamiento' AND estado = 'en_curso'
                             ORDER BY creada DESC LIMIT ${SESIONES_ENTRENAR_RESERVADAS}) s
       JOIN sesion_setups ss ON ss.sesion = s.id
       WHERE NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = ss.sesion AND r.setup = ss.setup)`,
    ).bind(usuarioId),
  ]);
  return new Set([...abiertos.results, ...entrenar.results].map((r) => r.setup));
}

/**
 * De `setups`, los que el usuario tiene en otra sesión abierta de examen, reto o duelo (no en `propias`): esos no se
 * revelan en ningún otro sitio hasta que se cierre (auditoría del 2026-11-04, §3.2.1 y §3.2.2).
 */
/**
 * La misma condición que `reservadosEnOtras`, para un setup y dentro del propio INSERT: sin hueco entre mirar y guardar
 * por el que se cuele un examen, un reto o un duelo creado justo en medio (revisión final de la auditoría del 2026-11-04).
 */
export function noReservadoEnOtras(usuarioId: string, setup: string, propia: string): { sql: string; valores: string[] } {
  return {
    sql: `NOT EXISTS (SELECT 1 FROM sesiones s JOIN sesion_setups ss ON ss.sesion = s.id
           WHERE s.usuario = ? AND s.tipo IN ('examen', 'fondeo', 'duelo') AND s.estado = 'en_curso' AND s.id <> ? AND ss.setup = ?)`,
    valores: [usuarioId, propia, setup],
  };
}

export async function reservadosEnOtras(db: D1Database, usuarioId: string, setups: readonly string[],
                                        propias: readonly string[]): Promise<Set<string>> {
  if (setups.length === 0) return new Set();
  const { results } = await db.prepare(
    `SELECT DISTINCT ss.setup FROM sesiones s JOIN sesion_setups ss ON ss.sesion = s.id
     WHERE s.usuario = ? AND s.tipo IN ('examen', 'fondeo', 'duelo') AND s.estado = 'en_curso'
       AND s.id NOT IN (${propias.map(() => "?").join(", ") || "''"}) AND ss.setup IN (${setups.map(() => "?").join(", ")})`,
  ).bind(usuarioId, ...propias, ...setups).all<{ setup: string }>();
  return new Set(results.map((r) => r.setup));
}

export async function elegirSetups(db: D1Database, usuarioId: string, filtros: Filtros, tamano: number,
                                   inicio: number): Promise<{ ids: string[]; filasLeidas: number }> {
  const limite = Math.min(tamano * 4, MAX_CANDIDATOS);
  const elegidos = filtros.activos?.length
    ? await candidatosPorActivo(db, filtros, limite, inicio)
    : await candidatosGenerales(db, filtros, limite, inicio);
  let { filasLeidas } = elegidos;
  const abiertos = elegidos.candidatos.length ? await setupsAbiertos(db, usuarioId) : new Set<string>();
  const candidatos = elegidos.candidatos.filter((id) => !abiertos.has(id));
  if (candidatos.length === 0) return { ids: [], filasLeidas };

  const vistos = await db.prepare(
    `SELECT setup FROM respuestas WHERE usuario = ? AND setup IN (${candidatos.map(() => "?").join(", ")})`,
  ).bind(usuarioId, ...candidatos).all<{ setup: string }>();
  filasLeidas += vistos.meta.rows_read ?? 0;
  const yaVistos = new Set(vistos.results.map((v) => v.setup));
  const ordenados = [...candidatos.filter((id) => !yaVistos.has(id)), ...candidatos.filter((id) => yaVistos.has(id))];
  return { ids: ordenados.slice(0, tamano), filasLeidas };
}

/**
 * Los topes de sesiones (20 por hora y 100 al día) como condición del propio INSERT … SELECT de la sesión: contar y guardar
 * en una sola sentencia, así varias creaciones a la vez no pasan todas con la última plaza (auditoría del 2026-11-04,
 * §3.2.5). `comprobarLimiteSesiones` sigue delante: corta pronto, antes de elegir setups, y da el mensaje.
 */
export function bajoTopeSesiones(usuarioId: string, ahora: number): { sql: string; valores: string[] } {
  const contar = "SELECT COUNT(*) FROM sesiones WHERE usuario = ? AND creada > ?";
  return {
    sql: `(${contar}) < ${MAX_SESIONES_HORA} AND (${contar}) < ${MAX_SESIONES_DIA}`,
    valores: [usuarioId, iso(ahora - 3_600_000), usuarioId, iso(ahora - 86_400_000)],
  };
}

/** Cuando el INSERT condicionado no guardó la sesión: el tope que saltó (o el de la hora, si entretanto dejó de saltar). */
export async function errorTopeSesiones(db: D1Database, usuarioId: string): Promise<never> {
  await comprobarLimiteSesiones(db, usuarioId);
  throw new ErrorHttp(429, "limite_sesiones", "Has creado muchas sesiones seguidas; espera un rato", { "Retry-After": "3600" });
}

export async function comprobarLimiteSesiones(db: D1Database, usuarioId: string): Promise<void> {
  const ahora = Date.now();
  const contar = (desdeMs: number) => db.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND creada > ?")
    .bind(usuarioId, new Date(desdeMs).toISOString()).first<{ n: number }>();
  const [hora, dia] = await Promise.all([contar(ahora - 3_600_000), contar(ahora - 86_400_000)]);
  if ((hora?.n ?? 0) >= MAX_SESIONES_HORA) {
    throw new ErrorHttp(429, "limite_sesiones", "Has creado muchas sesiones seguidas; espera un rato", { "Retry-After": "3600" });
  }
  if ((dia?.n ?? 0) >= MAX_SESIONES_DIA) {
    throw new ErrorHttp(429, "limite_sesiones", "Has llegado al límite de 100 sesiones al día", { "Retry-After": "3600" });
  }
}

export async function crearSesion(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionSesion.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const peticion = datos.data;
  if (peticion.tipo === "examen") return crearExamen(env, usuario);
  const tamano = tamanoPermitido(peticion, usuario, usuario.anonimo ? await contarRespondidas(env.DB, usuario.id) : 0);
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const { nivel, filtros } = peticion;
  const inicio = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const { ids } = await elegirSetups(env.DB, usuario.id, filtros, tamano, inicio);
  const id = crypto.randomUUID();
  const ahora = Date.now();
  const tope = bajoTopeSesiones(usuario.id, ahora);
  // También se guarda la sesión vacía: así los intentos sin setups cuentan para el tope y no salen gratis.
  const [sesionGuardada] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'entrenamiento', ?, ?, ?, ? WHERE ${tope.sql}`)
      .bind(id, usuario.id, nivel, JSON.stringify(filtros), iso(ahora), tamano, ...tope.valores),
    ...sentenciasSesionSetups(env.DB, id, ids, true),
  ]);
  if (sesionGuardada.meta.changes === 0) await errorTopeSesiones(env.DB, usuario.id);
  if (ids.length === 0) throw new ErrorHttp(422, "sin_setups", "Ningún setup cumple esos filtros");
  return json({ id, setups: ids }, 201);
}
