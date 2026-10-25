/**
 * Rangos y divisiones (spec de rangos, §4.3, y del hito 8, §4.4). Los cortes salen de dos valores de la simulación:
 * B (percentil 5 de los jugadores sin ventaja) y A (percentil 95), con W = A − B. Quince tramos de W/3 desde B − W:
 * Principiante, Intermedio, Avanzado, Experto y Maestro, cada uno con III, II y I. Por debajo de B − W sigue siendo
 * Principiante III y por encima de A + 3W, Maestro I.
 */

export type Rango = "principiante" | "intermedio" | "avanzado" | "experto" | "maestro";
export type Division = 1 | 2 | 3;   // I, II, III
export interface Cortes { b: number; a: number }

/** De `npm run simular-rangos -w @app/api` con el catálogo real del 2026-10-25 (118.800 setups, semilla 20261025). */
export const CORTES: Cortes = { b: 1381, a: 1634 };

/** Cuántos del ranking de puntuación son Leyenda (si además son Experto o Maestro). */
export const LEYENDAS = 10;

const RANGOS: readonly Rango[] = ["principiante", "intermedio", "avanzado", "experto", "maestro"];
const TRAMOS = RANGOS.length * 3;

/** `siguiente` es la puntuación en que empieza el tramo de arriba, o null en Maestro I. */
export function rangoDe(puntuacion: number, c: Cortes = CORTES): { rango: Rango; division: Division; siguiente: number | null } {
  const w = c.a - c.b;
  const inicio = c.b - w;
  const tramo = Math.min(TRAMOS - 1, Math.max(0, Math.floor((3 * (puntuacion - inicio)) / w)));
  return {
    rango: RANGOS[Math.floor(tramo / 3)],
    division: (3 - (tramo % 3)) as Division,
    siguiente: tramo === TRAMOS - 1 ? null : inicio + ((tramo + 1) * w) / 3,
  };
}

export function esLeyendable(r: Rango): boolean {
  return r === "experto" || r === "maestro";
}
