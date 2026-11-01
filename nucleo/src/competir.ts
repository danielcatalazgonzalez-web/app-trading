/**
 * Las competiciones (spec del hito 9): temporadas de rango con reinicio, el torneo semanal, los duelos y las medallas.
 * Aquí, las reglas puras y los números del hito, juntos para poder cambiarlos en un solo sitio.
 */
import { type Glicko, PUNTUACION_INICIAL } from "./glicko";
import { type Division, type Rango, rangoDe } from "./rangos";

/** Setups del torneo semanal: uno por activo, para que ningún gráfico delate a otro (spec §7.4). */
export const SETUPS_SEMANAL = 20;
export const SETUPS_DUELO = 10;
export const HORAS_DUELO = 48;
/** Duelos abiertos como mucho por retador. */
export const MAX_DUELOS_ABIERTOS = 10;
export const PUESTOS_MEDALLA = 3;
/** Al empezar una temporada, la puntuación recorre esta parte del camino hasta 1.500 (spec §5.2). */
export const FRACCION_REINICIO = 0.5;
/** El margen sube hasta aquí al empezar una temporada, para que las primeras partidas muevan más (spec §5.2). */
export const MARGEN_TEMPORADA = 200;
/** Solo estas sesiones juegan partida de Glicko y suman al % de aciertos (spec §6). */
export const TIPOS_QUE_PUNTUAN = ["examen", "semanal"] as const;

export type PuestoMedalla = 1 | 2 | 3;

export function reiniciar(g: Glicko): Glicko {
  return {
    puntuacion: PUNTUACION_INICIAL + (g.puntuacion - PUNTUACION_INICIAL) * FRACCION_REINICIO,
    margen: Math.max(g.margen, MARGEN_TEMPORADA),
    volatilidad: g.volatilidad,
  };
}

/** Las R de una decisión de nivel 2: la del lado elegido; «No operar» y lo no contestado, 0. */
export function rDe(decision: string, rCompra: number, rVenta: number): number {
  return decision === "compra" ? rCompra : decision === "venta" ? rVenta : 0;
}

/** Lo que saca de media quien elige al azar entre comprar, vender y no operar (spec §9), con 2 decimales. */
export function cifraAzar(rs: readonly { rCompra: number; rVenta: number }[]): number {
  const suma = rs.reduce((s, r) => s + (r.rCompra + r.rVenta) / 3, 0);
  return Math.round(suma * 100) / 100 || 0;   // sin «-0»
}

/** La insignia de una temporada: el rango y la división de la puntuación más alta que se alcanzó (spec §5.3). */
export function insigniaDe(maxima: number): { rango: Rango; division: Division } {
  const { rango, division } = rangoDe(Math.round(maxima));
  return { rango, division };
}

/** Con las cifras en el orden de la clasificación, los puestos con medalla: de los 3 primeros, los que superan al azar. */
export function medallasDe(cifras: readonly number[], azar: number): PuestoMedalla[] {
  return cifras.slice(0, PUESTOS_MEDALLA).flatMap((c, i) => (c > azar ? [(i + 1) as PuestoMedalla] : []));
}
