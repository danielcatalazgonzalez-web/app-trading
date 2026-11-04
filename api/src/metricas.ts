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

/** La señal de §15 de la fase 1: retención a 7 días del 20 % o más. */
export const SEÑAL_RETENCION_7 = 20;

const formato = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
const pct = (n: number, de: number) => (de === 0 ? "—" : `${formato.format((100 * n) / de)} %`);

const COLUMNAS = ["fecha", "nuevos", "jugaron", "se registran", "registros", "retos", "activos", "vuelven día 1", "vuelven día 7"];

/** Las medias de unos días: los porcentajes, ponderados por sus nuevos; los totales, por día. */
function media(dias: CifrasDia[]): { nuevos: number; jugaron: string; seRegistraron: string; registros: number; retos: number; activos: number;
                                     vuelven1: string; vuelven7: string } {
  const suma = (k: keyof Omit<CifrasDia, "fecha">) => dias.reduce((s, d) => s + d[k], 0);
  const porDia = (k: keyof Omit<CifrasDia, "fecha">) => (dias.length === 0 ? 0 : suma(k) / dias.length);
  return {
    nuevos: porDia("nuevos"), registros: porDia("registros"), retos: porDia("retos"), activos: porDia("activos"),
    jugaron: pct(suma("jugaron"), suma("nuevos")), seRegistraron: pct(suma("se_registraron"), suma("nuevos")),
    vuelven1: pct(suma("vuelven_1"), suma("nuevos")), vuelven7: pct(suma("vuelven_7"), suma("nuevos")),
  };
}

/**
 * La salida del comando `metricas` (spec del hito 11, §7.3): una tabla de texto, del día más reciente al más antiguo,
 * con los días abiertos (provisionales) marcados con «*»; debajo, las medias de los últimos 7 y 30 días cerrados y la
 * señal de la retención a 7 días.
 */
export function tablaMetricas(dias: (CifrasDia & { provisional: boolean })[]): string {
  const orden = [...dias].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const filas = orden.map((d) => [
    `${d.fecha}${d.provisional ? " *" : "  "}`, String(d.nuevos), pct(d.jugaron, d.nuevos), pct(d.se_registraron, d.nuevos), String(d.registros),
    String(d.retos), String(d.activos), pct(d.vuelven_1, d.nuevos), pct(d.vuelven_7, d.nuevos),
  ]);
  const anchos = COLUMNAS.map((c, i) => Math.max(c.length, ...filas.map((f) => f[i].length)));
  const linea = (f: string[]) => f.map((v, i) => (i === 0 ? v.padEnd(anchos[i]) : v.padStart(anchos[i]))).join("  ");

  const cerrados = orden.filter((d) => !d.provisional);
  const unDecimal = (n: number) => formato.format(n);
  const resumen = (titulo: string, n: number) => {
    const dd = cerrados.slice(0, n);
    if (dd.length === 0) return `${titulo}: sin días cerrados`;
    const m = media(dd);
    return `${titulo} (${dd.length === 1 ? "1 día cerrado" : `${dd.length} días cerrados`}): ${unDecimal(m.nuevos)} nuevos al día · jugaron ${m.jugaron} · se registran ${m.seRegistraron}`
      + ` · vuelven el día 1 ${m.vuelven1} y el día 7 ${m.vuelven7} · al día, ${unDecimal(m.registros)} registros, ${unDecimal(m.retos)} retos`
      + ` y ${unDecimal(m.activos)} activos`;
  };
  const treinta = cerrados.slice(0, 30);
  const nuevos30 = treinta.reduce((s, d) => s + d.nuevos, 0);
  const vuelven30 = treinta.reduce((s, d) => s + d.vuelven_7, 0);
  const señal = nuevos30 > 0 && (100 * vuelven30) / nuevos30 >= SEÑAL_RETENCION_7 ? "sí" : "no";

  return [
    linea(COLUMNAS),
    linea(anchos.map((a) => "-".repeat(a))),
    ...filas.map(linea),
    "",
    "* día sin cerrar (su semana no ha terminado o la tarea programada aún no lo ha cerrado): sus cifras pueden cambiar.",
    "",
    resumen("Media de 7 días", 7),
    resumen("Media de 30 días", 30),
    "",
    `>>> Retención a 7 días (30 días): ${pct(vuelven30, nuevos30)} · señal ≥ ${SEÑAL_RETENCION_7} %: ${señal} <<<`,
  ].join("\n");
}
