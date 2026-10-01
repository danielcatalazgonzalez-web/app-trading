import type { ResultadoReto, ResultadoSetup } from "../api/tipos";

/**
 * El «después» del reto con la forma que esperan los gráficos y la tarjeta del resultado. El servidor nunca envía el
 * lado contrario a la estrategia (adelantaría el siguiente setup); en el nivel 1 la app solo lee el de la estrategia
 * (`ladoDelResultado` → `direccion`), así que el otro lado repite ese mismo.
 */
export function aResultadoSetup(r: ResultadoReto): ResultadoSetup {
  return { v: 1, id: r.id, velas: r.velas, direccion: r.direccion, compra: r.resultado, venta: r.resultado };
}
