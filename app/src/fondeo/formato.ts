import { UNIDAD, formatearEntero, formatearNumero } from "../graficos/formato";

/**
 * Importe del reto (en céntimos) en dólares enteros, con punto de miles como en la tarjeta del resultado: «10.420 $»,
 * «−1.085 $», «+200 $». Antes, con la regla española, las cifras de 4 dígitos salían sin punto («−1085 $») y la misma
 * cifra se veía de dos maneras en la misma pantalla (auditoría del 2026-11-04, §6.5.2).
 */
export const formatearDolares = (centimos: number, conSigno = false) => `${formatearEntero(centimos / 100, conSigno)}${UNIDAD}$`;

/** El riesgo de una decisión: «0,25 %», «0,5 %», «1 %», «2 %». */
export const etiquetaRiesgo = (riesgo: number) => `${String(riesgo).replace(".", ",")}${UNIDAD}%`;

/** % del reto con dos decimales y signo: «+4,20 %». */
export const formatearPct = (pct: number) => `${formatearNumero(pct, 2)}${UNIDAD}%`;
