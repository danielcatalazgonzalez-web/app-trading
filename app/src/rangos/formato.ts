import type { Division, Rango, VistaRango } from "../api/tipos";
import { T } from "../textos";

const MENOS = "−";

/** «Avanzado II»; con Leyenda, «Leyenda». */
export const nombreDivision = (rango: Rango, division: Division) => `${T.rangos.nombres[rango]} ${T.rangos.divisiones[division]}`;

/** Lo que se ve en lugar del rango: «Leyenda», «Avanzado II», «Calibrando 7/20» o, sin ningún examen, «Sin rango». */
export function nombreRango(v: VistaRango): string {
  if (v.calibrando === 0) return T.rangos.sinRango;
  if (v.calibrando !== null) return T.rangos.calibrando(v.calibrando);
  return v.leyenda ? T.rangos.leyenda : nombreDivision(v.rango, v.division);
}

/** «+12», «−8» (con el signo menos de verdad) y «±0». */
export const formatearPuntos = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${MENOS}${-n}` : "±0");

/** La puntuación con el punto de los miles: «1.684». */
export const formatearPuntuacion = (n: number) => new Intl.NumberFormat("es-ES", { useGrouping: "always" }).format(n);

/** «2026-T5» → «sep-oct 2026». */
export function nombreTemporada(clave: string): string {
  const [anio, t] = clave.split("-T");
  const mes = (Number(t) - 1) * 2;
  const corto = (m: number) => new Intl.DateTimeFormat("es-ES", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2000, m, 1))).replace(".", "");
  return `${corto(mes)}-${corto(mes + 1)} ${anio}`;
}

/** La fecha local corta de un cierre: «31 dic» (un instante antes del cierre, que es medianoche UTC). */
export const fechaCierre = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(new Date(Date.parse(iso) - 1)).replace(".", "");
