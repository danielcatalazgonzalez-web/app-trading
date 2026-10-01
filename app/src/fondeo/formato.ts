import { formatearNumero } from "../graficos/formato";

/** Importe del reto (en céntimos) en dólares enteros: «10.420 $», «+200 $». */
export const formatearDolares = (centimos: number, conSigno = false) => `${formatearNumero(centimos / 100, 0, conSigno)} $`;

/** % del reto con dos decimales y signo: «+4,20 %». */
export const formatearPct = (pct: number) => `${formatearNumero(pct, 2)} %`;
