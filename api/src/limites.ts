import { SIN_RESPUESTA } from "@app/nucleo";
import { ErrorHttp } from "./http";

/** Límite aproximado con el limitador de Cloudflare: gratis y sin tocar la base de datos. */
export async function limitar(limitador: RateLimit, clave: string): Promise<void> {
  const { success } = await limitador.limit({ key: clave });
  if (!success) throw new ErrorHttp(429, "limite_ritmo", "Demasiadas peticiones; espera un minuto", { "Retry-After": "60" });
}

export const MAX_POR_MINUTO = 30;
export const MAX_POR_DIA = 500;

/**
 * Respuestas por minuto y por día de un usuario (cualquier modo, también el reto); no cuentan las «sin_respuesta» que
 * apunta el cierre de un examen.
 */
export async function comprobarLimites(db: D1Database, usuarioId: string): Promise<void> {
  const ahora = Date.now();
  const desde = (ms: number) => new Date(ahora - ms).toISOString();
  const [minuto, dia] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n, MIN(creada) AS primera FROM respuestas WHERE usuario = ? AND creada > ? AND decision <> '${SIN_RESPUESTA}'`)
      .bind(usuarioId, desde(60_000)).first<{ n: number; primera: string | null }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ? AND creada > ? AND decision <> '${SIN_RESPUESTA}'`)
      .bind(usuarioId, desde(86_400_000)).first<{ n: number }>(),
  ]);
  if ((minuto?.n ?? 0) >= MAX_POR_MINUTO) {
    // Lo justo hasta que la más antigua de la ventana cumpla un minuto: la app espera en silencio y reenvía.
    const espera = Math.max(1, Math.ceil((Date.parse(minuto!.primera!) + 60_000 - ahora) / 1000));
    throw new ErrorHttp(429, "limite_minuto", "Demasiadas respuestas seguidas; espera un momento", { "Retry-After": String(espera) });
  }
  if ((dia?.n ?? 0) >= MAX_POR_DIA) {
    throw new ErrorHttp(429, "limite_dia", "Has llegado al máximo de 500 setups de hoy", { "Retry-After": "3600" });
  }
}
