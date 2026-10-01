import { formatearNumero } from "../graficos/formato";

/** Importe del reto (en céntimos) en dólares enteros: «10.420 $», «+200 $». */
export const formatearDolares = (centimos: number, conSigno = false) => `${formatearNumero(centimos / 100, 0, conSigno)} $`;

/** El riesgo de una decisión: «0,25 %», «0,5 %», «1 %», «2 %». */
export const etiquetaRiesgo = (riesgo: number) => `${String(riesgo).replace(".", ",")} %`;

/** % del reto con dos decimales y signo: «+4,20 %». */
export const formatearPct = (pct: number) => `${formatearNumero(pct, 2)} %`;
