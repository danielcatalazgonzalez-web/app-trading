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
    // el tope de cada activo se calcula una vez (UPDATE … FROM); con la subconsulta por fila, SQLite recorría los
    // públicos del activo para cada setup de la cola: ~25 millones de filas leídas con el catálogo entero, cinco
    // veces lo que da D1 al día en el plan gratuito (revisión final del 3b)
    `UPDATE reserva_diario SET estado = 'quemado'
       FROM (
         SELECT s.activo, MAX(strftime('%Y-%m-%dT%H:%M:%SZ', julianday(s.momento)
                + CASE s.estilo WHEN 'swing' THEN ${MARGEN_DIARIO.swing} ELSE ${MARGEN_DIARIO.intradia} END)) AS hasta
         FROM setups s WHERE s.reserva = 0 AND s.momento IS NOT NULL GROUP BY s.activo
       ) AS limite
       WHERE reserva_diario.activo = limite.activo AND reserva_diario.estado = 'libre' AND reserva_diario.momento < limite.hasta`,
  ];
}

/**
 * El bloque del torneo semanal (spec del hito 9, §7.4): de cada activo, sus libres más recientes de la cola, que el reto
 * diario sirve del más antiguo al más reciente. Así ningún gráfico del reto, de Entrenar, del examen, del fondeo ni de un
 * duelo llega al tramo del torneo, y el «después» del reto se recorta en el primero del torneo (la cola es la misma). Más
 * de un año de torneos a uno por activo y semana.
 *
 * El examen y el Competitivo salen del grupo de competición (`RESERVA_COMPETICION`), que es posterior a este bloque. Sus
 * gráficos (400 velas por temporalidad; las D1 llegan ~560 días atrás) no llegan a él ni al del reto diario: la fábrica
 * deja un colchón y ningún público se resuelve dentro de lo que enseñan (spec del 2026-11-20, fugas entre setups, §4;
 * medido con `fabrica/scripts/medir_fugas.py`).
 */
export const POR_ACTIVO_SEMANAL = 60;

/** Pasa a uso «semanal» los `porActivo` libres más recientes de cada activo que aún no tenga ninguno. Idempotente. */
export function sentenciasReservaSemanal(porActivo = POR_ACTIVO_SEMANAL): string[] {
  if (!Number.isInteger(porActivo) || porActivo <= 0) throw new Error(`porActivo no válido: ${porActivo}`);
  return [
    `UPDATE reserva_diario SET uso = 'semanal' WHERE setup IN (
       SELECT setup FROM (
         SELECT setup, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento DESC, setup DESC) AS n
         FROM reserva_diario WHERE estado = 'libre' AND activo NOT IN (SELECT DISTINCT activo FROM reserva_diario WHERE uso = 'semanal')
       ) WHERE n <= ${porActivo})`,
  ];
}

/** Cómo queda la cola de un activo: `libre`, los libres del reto diario; `semanal`, los libres del torneo. */
export interface EstadoReservaActivo { activo: string; libre: number; usado: number; quemado: number; semanal: number }

/** Aplica las sentencias del reto y luego las del torneo en un lote y devuelve cómo queda la cola de cada activo (para los scripts de carga). */
export async function marcarReservaDiario(db: D1Database, porActivo = POR_ACTIVO_DIARIO, porActivoSemanal = POR_ACTIVO_SEMANAL):
    Promise<EstadoReservaActivo[]> {
  await db.batch([...sentenciasReservaDiario(porActivo), ...sentenciasReservaSemanal(porActivoSemanal)].map((s) => db.prepare(s)));
  const { results } = await db.prepare(
    `SELECT activo, SUM(estado = 'libre' AND uso = 'diario') AS libre, SUM(estado = 'usado') AS usado, SUM(estado = 'quemado') AS quemado,
            SUM(estado = 'libre' AND uso = 'semanal') AS semanal
     FROM reserva_diario GROUP BY activo ORDER BY activo`,
  ).all<EstadoReservaActivo>();
  return results;
}
