/**
 * El cierre diario de la medición (spec del hito 11, §7.2). Cuando empieza el octavo día de un día D (con su semana ya
 * cerrada), sus cifras se guardan en `metricas_dia` solo como números, sin usuario, y no se tocan más: borrar cuentas
 * después no las cambia, así que la retención no mejora sola. Los eventos con usuario se borran a los 30 días, siempre
 * después de cerrar sus días. Es un paso del mantenimiento de la tarea programada: como mucho un día por pasada.
 */
import { fechaUtc, sumarDias } from "@app/nucleo";

export interface CifrasDia {
  fecha: string;
  nuevos: number;
  jugaron: number;
  se_registraron: number;
  registros: number;
  retos: number;
  activos: number;
  vuelven_1: number;
  vuelven_7: number;
}

/** El día se cierra cuando han pasado sus 7 días siguientes: D ≤ hoy − 8. */
export const DIAS_CIERRE = 8;
/** Los eventos con usuario se borran cuando tienen más de 30 días (dia < hoy − 30). */
export const DIAS_EVENTOS = 30;

/** Los nuevos del día ?1 que tienen un evento `tipo` entre los días ?1 + desde y ?1 + hasta. */
const deLosNuevos = (tipo: string, desde: number, hasta: number) => `(SELECT COUNT(*) FROM eventos a WHERE a.tipo = 'apertura' AND a.dia = ?1
    AND EXISTS (SELECT 1 FROM eventos e WHERE e.usuario = a.usuario AND e.tipo = '${tipo}'
                AND e.dia BETWEEN date(?1, '+${desde} day') AND date(?1, '+${hasta} day')))`;
const delDia = (tipo: string) => `(SELECT COUNT(*) FROM eventos WHERE tipo = '${tipo}' AND dia = ?1)`;

/**
 * Las cifras del día ?1 (AAAA-MM-DD), en una fila con las columnas de `CifrasDia`: los nuevos (aperturas del día); de
 * ellos, los que jugaron y los que se registraron en sus primeros 7 días (D a D + 6) y los que volvieron el día
 * siguiente y el séptimo; y los totales del día de registros, retos completados y visitas.
 */
export const SQL_CIFRAS_DIA = `SELECT ?1 AS fecha,
  ${delDia("apertura")} AS nuevos,
  ${deLosNuevos("primer_ejercicio", 0, 6)} AS jugaron,
  ${deLosNuevos("registro", 0, 6)} AS se_registraron,
  ${delDia("registro")} AS registros,
  ${delDia("reto_diario")} AS retos,
  ${delDia("visita")} AS activos,
  ${deLosNuevos("visita", 1, 1)} AS vuelven_1,
  ${deLosNuevos("visita", 7, 7)} AS vuelven_7`;

/**
 * Cierra el día más antiguo que ya se puede cerrar y no tiene fila; si no hay ninguno, borra los eventos de más de 30
 * días (todos sus días ya están cerrados). Devuelve si ha hecho algo. Como mucho tres consultas.
 *
 * Los días se cierran en orden, así que basta buscar después del último cerrado: un día sin eventos nunca tiene fila,
 * y los eventos nuevos siempre llevan el día en que ocurren (o, al fusionar, el de un día que ya tenía eventos).
 */
export async function cerrarMetricas(db: D1Database, ahora: number): Promise<boolean> {
  const hoy = fechaUtc(ahora);
  const siguiente = await db.prepare(
    `SELECT MIN(dia) AS dia FROM eventos
      WHERE dia > COALESCE((SELECT MAX(fecha) FROM metricas_dia), '') AND dia <= ?1`,
  ).bind(sumarDias(hoy, -DIAS_CIERRE)).first<{ dia: string | null }>();
  if (siguiente?.dia) {
    await db.prepare(`INSERT INTO metricas_dia (fecha, nuevos, jugaron, se_registraron, registros, retos, activos, vuelven_1, vuelven_7)
                      ${SQL_CIFRAS_DIA}`).bind(siguiente.dia).run();
    return true;
  }
  const r = await db.prepare("DELETE FROM eventos WHERE dia < ?").bind(sumarDias(hoy, -DIAS_EVENTOS)).run();
  return r.meta.changes > 0;
}
