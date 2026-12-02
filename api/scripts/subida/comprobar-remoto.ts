/**
 * Antes de publicar, el catálogo se comprueba en la base de producción, no en lo apuntado en el ordenador (revisión
 * final del 3b): cada activo con los setups de la salida de la fábrica y la cola del reto diario preparada. Sin
 * imports de Node. Lee una vez la tabla entera (~132.000 filas de los 5 millones del día).
 */
import type { D1Database } from "@cloudflare/workers-types";

type Base = Pick<D1Database, "prepare">;

export async function problemasCatalogoRemoto(db: Base, esperado: Record<string, number>): Promise<string[]> {
  const problemas: string[] = [];
  // la base recién creada no tiene tablas hasta la primera subida, que aplica las migraciones
  const tabla = await db.prepare("SELECT 1 AS hay FROM sqlite_master WHERE type = 'table' AND name = 'setups'").first<{ hay: number }>();
  if (!tabla) return ["La base de producción está sin migrar ni cargar: aún no se ha hecho ninguna subida"];
  const { results } = await db.prepare("SELECT activo, COUNT(*) AS n FROM setups GROUP BY activo").all<{ activo: string; n: number }>();
  const hay = new Map(results.map((f) => [f.activo, f.n]));
  for (const [activo, n] of Object.entries(esperado)) {
    const enD1 = hay.get(activo) ?? 0;
    if (enD1 !== n) problemas.push(`${activo}: ${enD1} setups en producción y ${n} en la salida de la fábrica`);
  }
  for (const activo of hay.keys()) if (!(activo in esperado)) problemas.push(`${activo}: está en producción y no en la salida de la fábrica`);
  const cola = await db.prepare("SELECT COUNT(*) AS n FROM reserva_diario").first<{ n: number }>();
  if (!cola?.n) problemas.push("La reserva del reto diario y del torneo está vacía en producción");
  return problemas;
}
