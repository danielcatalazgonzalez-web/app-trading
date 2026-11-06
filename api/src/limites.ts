import { SIN_RESPUESTA } from "@app/nucleo";
import { ErrorHttp } from "./http";

/** Límite aproximado con el limitador de Cloudflare: gratis y sin tocar la base de datos. */
export async function limitar(limitador: RateLimit, clave: string): Promise<void> {
  const { success } = await limitador.limit({ key: clave });
  if (!success) throw new ErrorHttp(429, "limite_ritmo", "Demasiadas peticiones; espera un minuto", { "Retry-After": "60" });
}

export const MAX_POR_MINUTO = 30;
/** Bajado de 500 a 200 (decisión del autor tras la auditoría del 2026-11-04, §3.2.3): con cuentas secundarias, cada una
 *  enseñaba 500 resultados al día y el catálogo de difíciles se mapeaba en unas semanas. */
export const MAX_POR_DIA = 200;

const contarDesde = `SELECT COUNT(*) FROM respuestas WHERE usuario = ? AND creada > ? AND decision <> '${SIN_RESPUESTA}'`;

/**
 * Los topes de respuestas como condición del propio INSERT … SELECT … WHERE (auditoría del 2026-11-04, §3.2.5): contar y
 * guardar en una sola sentencia, así varias peticiones a la vez no se llevan todas la última plaza. Si no guarda nada y
 * no había respuesta, `errorDeTope` dice cuál saltó.
 */
export function bajoLosTopes(usuarioId: string, ahora: number): { sql: string; valores: string[] } {
  return {
    sql: `(${contarDesde}) < ${MAX_POR_MINUTO} AND (${contarDesde}) < ${MAX_POR_DIA}`,
    valores: [usuarioId, new Date(ahora - 60_000).toISOString(), usuarioId, new Date(ahora - 86_400_000).toISOString()],
  };
}

/** El error de un INSERT con `bajoLosTopes` que no guardó nada: el tope que salta o, si entretanto ya no salta, espera un segundo. */
export async function errorDeTope(db: D1Database, usuarioId: string): Promise<never> {
  await comprobarLimites(db, usuarioId);
  throw new ErrorHttp(429, "limite_minuto", "Demasiadas respuestas seguidas; espera un momento", { "Retry-After": "1" });
}

/**
 * Respuestas por minuto y por día de un usuario (cualquier modo, también el reto); no cuentan las «sin_respuesta» que
 * apunta el cierre de un examen o de un duelo.
 */
export async function comprobarLimites(db: D1Database, usuarioId: string): Promise<void> {
  const ahora = Date.now();
  const desde = (ms: number) => new Date(ahora - ms).toISOString();
  const [minuto, dia] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n, MIN(creada) AS primera FROM respuestas WHERE usuario = ? AND creada > ? AND decision <> '${SIN_RESPUESTA}'`)
      .bind(usuarioId, desde(60_000)).first<{ n: number; primera: string | null }>(),
    db.prepare(contarDesde.replace("COUNT(*)", "COUNT(*) AS n")).bind(usuarioId, desde(86_400_000)).first<{ n: number }>(),
  ]);
  if ((minuto?.n ?? 0) >= MAX_POR_MINUTO) {
    // Lo justo hasta que la más antigua de la ventana cumpla un minuto: la app espera en silencio y reenvía.
    const espera = Math.max(1, Math.ceil((Date.parse(minuto!.primera!) + 60_000 - ahora) / 1000));
    throw new ErrorHttp(429, "limite_minuto", "Demasiadas respuestas seguidas; espera un momento", { "Retry-After": String(espera) });
  }
  if ((dia?.n ?? 0) >= MAX_POR_DIA) {
    throw new ErrorHttp(429, "limite_dia", `Has llegado al máximo de ${MAX_POR_DIA} setups de hoy`, { "Retry-After": "3600" });
  }
}
