/**
 * Los invitados sin actividad en 90 días se borran solos, con todo lo suyo (spec del hito 6, decisión del 2026-10-13;
 * decisión 13 del plan; 90 días en lugar de 30 por decisión del autor del 2026-11-03, spec del hito 11 §9): el invitado
 * no puede borrar sus datos (empezaría otra cuenta con 20 setups) y así ejerce su derecho de supresión. «Sin
 * actividad»: creado hace más de 90 días y sin sesiones ni respuestas en los últimos 90. La cuenta anónima de Firebase
 * no se toca desde aquí, y la limpieza de cuentas anónimas del proveedor se deja apagada (borraría a los 30 días de
 * crearla aunque se use; se comprueba en el 3b).
 */
import { sentenciasBorrarUsuarios } from "./cuenta";
import type { Env } from "./env";

export const DIAS_INVITADO = 90;

/**
 * Borra de una vez como mucho `lote` invitados inactivos y devuelve cuántos. La tarea programada lo llama en cada
 * pasada (auditoría del 2026-10-28, §3.3): hasta 96 × 50 al día. Los busca por el índice de solo invitados.
 */
export async function borrarInvitadosInactivos(env: Env, ahora: number, lote = 50): Promise<number> {
  const corte = new Date(ahora - DIAS_INVITADO * 86_400_000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT u.id FROM usuarios u INDEXED BY usuarios_invitados WHERE u.anonimo = 1 AND u.creado < ?1
       AND NOT EXISTS (SELECT 1 FROM sesiones s WHERE s.usuario = u.id AND s.creada >= ?1)
       AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = u.id AND r.creada >= ?1)
     LIMIT ?2`,
  ).bind(corte, lote).all<{ id: string }>();
  if (results.length === 0) return 0;
  await env.DB.batch(sentenciasBorrarUsuarios(env, results.map((u) => u.id), ahora, true));   // solo lo que puede tener un invitado
  return results.length;
}
