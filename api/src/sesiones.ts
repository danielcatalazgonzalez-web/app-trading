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
  z.strictObject({
    tipo: z.literal("examen"),
    nivel: Nivel,
    tamano: z.union([z.literal(30), z.literal(60), z.literal(100)]),
    filtros: FiltrosEsquema.default({}),
  }),
]);

const COLUMNAS: Record<keyof Filtros, string> = {
  activos: "activo", estilos: "estilo", estrategias: "estrategia", dificultades: "dificultad",
  tendencias: "tendencia", volatilidades: "volatilidad", sesiones: "sesion",
};

/**
 * Hasta `tamano` setups que cumplan los filtros, nunca de la reserva, empezando en un punto al azar del
 * índice (reserva, azar) y dando prioridad a los que el usuario no ha respondido.
 * Cada tramo mira como mucho VENTANA filas del índice: con filtros muy estrechos la sesión sale más corta
 * (o vacía), pero una petición nunca recorre todo el catálogo.
 */
export async function elegirSetups(db: D1Database, usuarioId: string, filtros: Filtros, tamano: number,
                                   inicio: number): Promise<{ ids: string[]; filasLeidas: number }> {
  const condiciones: string[] = [];
  const valores: string[] = [];
  for (const [clave, columna] of Object.entries(COLUMNAS) as [keyof Filtros, string][]) {
    const elegidos = filtros[clave];
    if (elegidos?.length) {
      condiciones.push(` AND ${columna} IN (${elegidos.map(() => "?").join(", ")})`);
      valores.push(...elegidos);
    }
  }
  const limite = Math.min(tamano * 4, MAX_CANDIDATOS);
  // La subconsulta con LIMIT no se funde con la de fuera: primero se corta la ventana y después se filtra.
  const tramo = (operador: ">=" | "<", cuantos: number) => db.prepare(
    `SELECT id FROM (
       SELECT id, activo, estilo, estrategia, tendencia, volatilidad, sesion, dificultad, azar
       FROM setups INDEXED BY setups_azar WHERE reserva = 0 AND azar ${operador} ? ORDER BY azar LIMIT ${VENTANA}
     ) WHERE 1 = 1${condiciones.join("")} ORDER BY azar LIMIT ?`,
  ).bind(inicio, ...valores, cuantos).all<{ id: string }>();

  const primero = await tramo(">=", limite);
  let filas = primero.results;
  let filasLeidas = primero.meta.rows_read ?? 0;
  if (filas.length < limite) {   // no bastó con el primer tramo: se da la vuelta desde el principio
    const segundo = await tramo("<", limite - filas.length);
    filas = filas.concat(segundo.results);
    filasLeidas += segundo.meta.rows_read ?? 0;
  }
  if (filas.length === 0) return { ids: [], filasLeidas };

  const candidatos = filas.map((f) => f.id);
  const vistos = await db.prepare(
    `SELECT setup FROM respuestas WHERE usuario = ? AND setup IN (${candidatos.map(() => "?").join(", ")})`,
  ).bind(usuarioId, ...candidatos).all<{ setup: string }>();
  filasLeidas += vistos.meta.rows_read ?? 0;
  const yaVistos = new Set(vistos.results.map((v) => v.setup));
  const ordenados = [...candidatos.filter((id) => !yaVistos.has(id)), ...candidatos.filter((id) => yaVistos.has(id))];
  return { ids: ordenados.slice(0, tamano), filasLeidas };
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
  const tamano = tamanoPermitido(peticion, usuario, usuario.anonimo ? await contarRespondidas(env.DB, usuario.id) : 0);
  if (peticion.tipo === "examen") return crearExamen(env, usuario, { ...peticion, tamano });
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const { nivel, filtros } = peticion;
  const inicio = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const { ids } = await elegirSetups(env.DB, usuario.id, filtros, tamano, inicio);
  const id = crypto.randomUUID();
  // También se guarda la sesión vacía: así los intentos sin setups cuentan para el tope y no salen gratis.
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', ?, ?, ?, ?)")
      .bind(id, usuario.id, nivel, JSON.stringify(filtros), new Date().toISOString(), tamano),
    ...ids.map((setup, orden) => env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, ?)")
      .bind(id, setup, orden)),
  ]);
  if (ids.length === 0) throw new ErrorHttp(422, "sin_setups", "Ningún setup cumple esos filtros");
  return json({ id, setups: ids }, 201);
}
