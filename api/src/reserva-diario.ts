/**
 * La reserva del reto diario (spec del hito 6, §5): el bloque final de cada activo, de los dos estilos juntos y por
 * momento, pasa a reserva = 2 y a la cola `reserva_diario`. Los primeros del bloque que caen dentro del «después» de
 * algún setup público se queman. Nunca vuelven al catálogo general. Idempotente: con el activo ya en la cola no elige
 * otro bloque, y una recarga que devuelva el bloque a público (el «upsert» de la carga pone reserva = 0) lo vuelve a
 * marcar.
 */
export const POR_ACTIVO_DIARIO = 220;

/**
 * Margen con el último público, en días, por estilo: el «después» llega hasta el fin del lado más largo más 20 velas
 * (fabrica/src/fabrica/generar.py), más que `cierre`; en intradía cabe en 12 h y en swing en 16 días.
 */
export const MARGEN_DIARIO = { intradia: 0.5, swing: 16 } as const;

/** Las sentencias, en orden: elegir el bloque de los activos nuevos, marcarlo (otra vez si hace falta) y quemar. */
export function sentenciasReservaDiario(porActivo = POR_ACTIVO_DIARIO): string[] {
  if (!Number.isInteger(porActivo) || porActivo <= 0) throw new Error(`porActivo no válido: ${porActivo}`);
  return [
    `INSERT INTO reserva_diario (setup, activo, momento, estado)
       SELECT id, activo, momento, 'libre' FROM (
         SELECT id, activo, momento, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento DESC, id DESC) AS n
         FROM setups
         WHERE reserva = 0 AND momento IS NOT NULL AND activo NOT IN (SELECT DISTINCT activo FROM reserva_diario)
       ) WHERE n <= ${porActivo}`,
    "UPDATE setups SET reserva = 2 WHERE reserva <> 2 AND id IN (SELECT setup FROM reserva_diario)",
    `UPDATE reserva_diario SET estado = 'quemado'
       WHERE estado = 'libre' AND momento < (
         SELECT MAX(strftime('%Y-%m-%dT%H:%M:%SZ', julianday(s.momento)
                + CASE s.estilo WHEN 'swing' THEN ${MARGEN_DIARIO.swing} ELSE ${MARGEN_DIARIO.intradia} END))
         FROM setups s WHERE s.activo = reserva_diario.activo AND s.reserva = 0 AND s.momento IS NOT NULL
       )`,
  ];
}

export interface EstadoReservaActivo { activo: string; libre: number; usado: number; quemado: number }

/** Aplica las sentencias en un lote y devuelve cómo queda la cola de cada activo (para los scripts de carga). */
export async function marcarReservaDiario(db: D1Database, porActivo = POR_ACTIVO_DIARIO): Promise<EstadoReservaActivo[]> {
  await db.batch(sentenciasReservaDiario(porActivo).map((s) => db.prepare(s)));
  const { results } = await db.prepare(
    `SELECT activo, SUM(estado = 'libre') AS libre, SUM(estado = 'usado') AS usado, SUM(estado = 'quemado') AS quemado
     FROM reserva_diario GROUP BY activo ORDER BY activo`,
  ).all<EstadoReservaActivo>();
  return results;
}
