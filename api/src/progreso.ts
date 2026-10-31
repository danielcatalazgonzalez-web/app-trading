/** Decisiones reveladas del usuario para el mapa de tu ojo, que calcula la app (spec del hito 5, §7). */
import { SIN_RESPUESTA } from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { COLUMNAS_DECISION, type FilaDecision, aDecision } from "./examenes";
import { json } from "./http";

export const PAGINA_DECISIONES = 1000;

/**
 * Reveladas = de Entrenamiento o de exámenes cerrados; solo la primera respuesta a cada setup, y nunca los setups que
 * un examen cerrado antes de tiempo dejó sin contestar; por páginas desde un id. `version` sube al cerrar un examen o fusionar cuentas: la app tira su copia y vuelve a empezar.
 */
export async function decisionesReveladas(env: Env, usuario: Usuario, desde: number): Promise<Response> {
  exigirRegistrado(usuario);
  const [pagina, fila] = await Promise.all([
    env.DB.prepare(
      `SELECT ${COLUMNAS_DECISION}
       FROM respuestas r JOIN sesiones s ON s.id = r.sesion JOIN setups st ON st.id = r.setup
       WHERE r.usuario = ? AND r.id > ? AND (s.tipo = 'entrenamiento' OR s.estado = 'terminada') AND r.decision <> '${SIN_RESPUESTA}'
         AND r.id = (SELECT MIN(r2.id) FROM respuestas r2 WHERE r2.usuario = r.usuario AND r2.setup = r.setup AND r2.decision <> '${SIN_RESPUESTA}')
       ORDER BY r.id LIMIT ${PAGINA_DECISIONES + 1}`,
    ).bind(usuario.id, desde).all<FilaDecision>(),
    env.DB.prepare("SELECT progreso_version FROM usuarios WHERE id = ?").bind(usuario.id).first<{ progreso_version: number }>(),
  ]);
  const filas = pagina.results;
  const hayMas = filas.length > PAGINA_DECISIONES;
  const decisiones = filas.slice(0, PAGINA_DECISIONES).map(aDecision);
  return json({ decisiones, siguiente: hayMas ? decisiones[decisiones.length - 1].id : null, version: fila?.progreso_version ?? 0 });
}
