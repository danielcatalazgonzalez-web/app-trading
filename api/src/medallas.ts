/**
 * Las medallas (spec del hito 9, §10): oro, plata y bronce para los 3 primeros del torneo semanal (se dan al cerrarlo,
 * en semanal.ts) y de cada temporada del Competitivo (aquí), solo si superan al azar o, en el Competitivo, con puntos
 * positivos. Se guardan al cerrar y no cambian después; se borran con la cuenta.
 */
import { DIAS_MINIMOS_TORNEO, PUESTOS_MEDALLA, type PuestoMedalla, SETUPS_MINIMOS_TORNEO, periodoAnterior, periodoDe } from "@app/nucleo";

export interface MedallaVista { tipo: "semanal" | "competitivo"; periodo: string; puesto: PuestoMedalla; cifra: number; participantes: number }

/** Las medallas de un usuario, de la más reciente a la más antigua (50 como mucho). */
export async function medallasDe(db: D1Database, usuarioId: string): Promise<MedallaVista[]> {
  const { results } = await db.prepare(
    "SELECT tipo, periodo, puesto, cifra, participantes FROM medallas WHERE usuario = ? ORDER BY creada DESC, id DESC LIMIT 50",
  ).bind(usuarioId).all<MedallaVista>();
  return results;
}

/**
 * Las medallas del Competitivo de la temporada anterior, en la tarea programada: cuando ya no le queda ninguna cuenta
 * abierta (las cierra `cerrarTemporada` por tandas), una sola vez (marca `competitivo:<temporada>` en `cierres`). Los 3
 * primeros clasificados visibles (50 setups en 10 días, sin perder la cuenta), por puntos y, si empatan, quien llegó antes;
 * cada uno, solo con puntos positivos.
 */
export async function medallasCompetitivo(db: D1Database, ahora: number): Promise<boolean> {
  const temporada = periodoAnterior("temporada", periodoDe("temporada", ahora).clave);
  const marca = `competitivo:${temporada}`;
  // una consulta: la tarea lo mira en casi todas las pasadas
  const toca = await db.prepare(
    `SELECT NOT EXISTS (SELECT 1 FROM cierres WHERE clave = ?)
       AND NOT EXISTS (SELECT 1 FROM torneos_fondeo WHERE temporada = ? AND estado = 'en_curso') AS toca`,
  ).bind(marca, temporada).first<{ toca: number }>();
  if (!toca?.toca) return false;
  const cuando = new Date(ahora).toISOString();
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada)
       SELECT usuario, 'competitivo', ?, n, puntos, total, ? FROM (
         SELECT x.usuario, x.puntos, ROW_NUMBER() OVER (ORDER BY x.puntos DESC, x.alcanzado ASC) AS n, COUNT(*) OVER () AS total
         FROM torneos_fondeo x JOIN usuarios u ON u.id = x.usuario
         WHERE x.temporada = ? AND x.estado IN ('en_curso', 'terminada') AND x.dias >= ${DIAS_MINIMOS_TORNEO} AND x.setups >= ${SETUPS_MINIMOS_TORNEO}
           AND u.apodo IS NOT NULL AND u.oculto = 0
       ) WHERE n <= ${PUESTOS_MEDALLA} AND puntos > 0`,
    ).bind(temporada, cuando, temporada),
    db.prepare("INSERT OR IGNORE INTO cierres (clave, hecho) VALUES (?, ?)").bind(marca, cuando),
  ]);
  return true;
}
