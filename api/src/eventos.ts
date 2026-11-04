/**
 * Eventos de la medición propia (spec del hito 11, §7.1). Cada evento se apunta en la petición en que ocurre; si falla,
 * la petición del usuario sigue. `apertura`, `primer_ejercicio` y `registro` son uno por usuario; `visita` y
 * `reto_diario`, uno por usuario y día UTC (los índices únicos de la 0014 descartan los repetidos). `primer_ejercicio`
 * y `reto_diario` los apuntan disparadores de SQLite, no este módulo.
 */
import { fechaUtc } from "@app/nucleo";

export type TipoEvento = "apertura" | "visita" | "primer_ejercicio" | "reto_diario" | "registro";

/** La sentencia que apunta un evento (para ir en un lote con lo que ya se escribe). */
export function sentenciaEvento(db: D1Database, usuario: string, tipo: TipoEvento, ahora: number): D1PreparedStatement {
  return db.prepare("INSERT OR IGNORE INTO eventos (usuario, tipo, dia, creado) VALUES (?, ?, ?, ?)")
    .bind(usuario, tipo, fechaUtc(ahora), new Date(ahora).toISOString());
}

/** Apunta un evento suelto. Nunca lanza: un fallo de la medición no puede romper la petición. */
export async function apuntarEvento(db: D1Database, usuario: string, tipo: TipoEvento, ahora: number): Promise<void> {
  try {
    await sentenciaEvento(db, usuario, tipo, ahora).run();
  } catch (e) {
    console.error(`No se pudo apuntar el evento ${tipo}:`, e);
  }
}
