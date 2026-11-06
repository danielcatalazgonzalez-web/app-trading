/**
 * Las temporadas de rango (spec del hito 9, §5): duran 2 meses, las del Competitivo. Al cambiar, se guarda la puntuación
 * final y la máxima de quien jugó en la vieja (su insignia y el ranking de esa temporada) y la de todos recorre la mitad
 * del camino hasta 1.500, con el margen subido para que las primeras partidas muevan más. Lo hace la tarea programada y,
 * si aún no ha pasado, la primera puntuación de cada usuario en la temporada nueva (`puntuarPendientes`).
 */
import {
  type Division, FRACCION_REINICIO, LEYENDAS, MARGEN_TEMPORADA, PUNTUACION_INICIAL, type Rango, esLeyendable, insigniaDe, periodoDe, rangoDe,
} from "@app/nucleo";

export interface Insignia { temporada: string; rango: Rango; division: Division; leyenda: boolean }

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * Las dos sentencias del cierre, para todos o para un usuario: guardar a quien jugó en su temporada con la calibración
 * hecha (`maxima` no nula) y reiniciar las filas de temporadas anteriores a `temporada`, que pasan a ser de ella. Una
 * fila sin temporada (solo las sembradas a mano) no se toca.
 */
export function sentenciasCerrarTemporada(db: D1Database, temporada: string, inicio: string, usuario?: string): D1PreparedStatement[] {
  const deUsuario = usuario ? " AND usuario = ?" : "";
  const suyo = usuario ? [usuario] : [];
  return [
    db.prepare(
      `INSERT OR IGNORE INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado)
       SELECT usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado FROM puntuaciones
       WHERE temporada < ? AND maxima IS NOT NULL${deUsuario}`,
    ).bind(temporada, ...suyo),
    db.prepare(
      `UPDATE puntuaciones SET puntuacion = ${PUNTUACION_INICIAL} + (puntuacion - ${PUNTUACION_INICIAL}) * ${FRACCION_REINICIO},
         margen = MAX(margen, ${MARGEN_TEMPORADA}), maxima = NULL, temporada = ?, alcanzado = ?
       WHERE temporada < ?${deUsuario}`,
    ).bind(temporada, inicio, temporada, ...suyo),
  ];
}

/** El paso de la tarea programada: una vez por temporada (marca `rango:<temporada>` en `cierres`). */
export async function cerrarTemporadaRango(db: D1Database, ahora: number): Promise<boolean> {
  const { clave, inicio } = periodoDe("temporada", ahora);
  const marca = `rango:${clave}`;
  if (await db.prepare("SELECT 1 FROM cierres WHERE clave = ?").bind(marca).first()) return false;
  await db.batch([
    ...sentenciasCerrarTemporada(db, clave, iso(inicio)),
    db.prepare("INSERT OR IGNORE INTO cierres (clave, hecho) VALUES (?, ?)").bind(marca, iso(ahora)),
  ]);
  return true;
}

interface FilaInsignia { temporada: string; puntuacion: number; maxima: number; visible: number; delante: number }

/**
 * Las insignias de un usuario, de la temporada más reciente a la más antigua: el rango más alto que alcanzó en cada una,
 * o Leyenda si acabó entre los 10 primeros visibles de esa temporada siendo al menos Experto (las cuentas borradas
 * también ocupan su puesto, como en la lista).
 */
export async function insigniasDe(db: D1Database, usuarioId: string): Promise<Insignia[]> {
  // de los de delante solo importa si son menos de 10 (Leyenda): se cuentan como mucho 10, desde arriba por el índice de
  // la clasificación, y no todos los jugadores de cada temporada en cada perfil (auditoría del 2026-11-04, §3.3.3)
  const { results } = await db.prepare(
    `SELECT t.temporada, t.puntuacion, t.maxima, (u.apodo IS NOT NULL AND u.oculto = 0) AS visible,
       (SELECT COUNT(*) FROM (
          SELECT 1 FROM temporadas_rango o INDEXED BY temporadas_rango_ranking LEFT JOIN usuarios v ON v.id = o.usuario
          WHERE o.temporada = t.temporada AND o.puntuacion >= t.puntuacion AND ((v.apodo IS NOT NULL AND v.oculto = 0) OR o.usuario IS NULL)
            AND o.id <> t.id AND (o.puntuacion > t.puntuacion OR o.alcanzado < t.alcanzado)
          LIMIT ${LEYENDAS})) AS delante
     FROM temporadas_rango t JOIN usuarios u ON u.id = t.usuario WHERE t.usuario = ? ORDER BY t.temporada DESC`,
  ).bind(usuarioId).all<FilaInsignia>();
  return results.map((f) => ({
    temporada: f.temporada, ...insigniaDe(f.maxima),
    leyenda: f.visible === 1 && f.delante < LEYENDAS && esLeyendable(rangoDe(Math.round(f.puntuacion)).rango),
  }));
}
