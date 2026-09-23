/** Medición frente al azar (spec §4.10). p = proporción de repeticiones al azar que igualan o superan al usuario. */
import { mulberry32 } from "./aleatorio";

export const MIN_DECISIONES = 30;
export const MIN_OPERACIONES = 10;
export const REPETICIONES = 10_000;
export const SEMILLA = 20260922;
const TOLERANCIA = 1e-9;

export type Estado = "datos_insuficientes" | "sin_filtrar" | "verde" | "amarillo" | "rojo";

export interface Veredicto {
  estado: Estado;
  ventaja: number | null;   // en R por operación, frente al azar
  p: number | null;         // probabilidad de que sea suerte
  n: number;                // decisiones
  operaciones: number;
}

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function semaforo(ventaja: number, p: number): Estado {
  if (ventaja > 0 && p < 0.05) return "verde";
  if (ventaja > 0 && p < 0.2) return "amarillo";
  return "rojo";
}

/** Nivel 1: probabilidad de que k setups elegidos al azar (sin repetir) sumen al menos sumaUsuario. */
export function pNivel1(rs: number[], k: number, sumaUsuario: number, repeticiones = REPETICIONES): number {
  const n = rs.length;
  const total = suma(rs);
  const m = Math.min(k, n - k);          // se sortea el grupo más pequeño: los elegidos o los descartados
  const complemento = m !== k;
  const valores = Float64Array.from(rs);
  const siguiente = mulberry32(SEMILLA);
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) {
    let s = 0;
    for (let j = 0; j < m; j++) {        // Fisher-Yates parcial
      const x = j + Math.floor((siguiente() / 4294967296) * (n - j));
      const t = valores[j];
      valores[j] = valores[x];
      valores[x] = t;
      s += valores[j];
    }
    if ((complemento ? total - s : s) >= sumaUsuario - TOLERANCIA) alcanzan++;
  }
  return alcanzan / repeticiones;
}

export function veredictoNivel1(decisiones: { entro: boolean; r: number }[], repeticiones = REPETICIONES): Veredicto {
  const n = decisiones.length;
  const elegidos = decisiones.filter((d) => d.entro).map((d) => d.r);
  const k = elegidos.length;
  const sinVeredicto = (estado: Estado): Veredicto => ({ estado, ventaja: null, p: null, n, operaciones: k });
  if (n < MIN_DECISIONES) return sinVeredicto("datos_insuficientes");
  if (k === 0 || k === n) return sinVeredicto("sin_filtrar");
  if (k < MIN_OPERACIONES) return sinVeredicto("datos_insuficientes");
  const rs = decisiones.map((d) => d.r);
  const sumaUsuario = suma(elegidos);
  const ventaja = sumaUsuario / k - suma(rs) / n;
  const p = pNivel1(rs, k, sumaUsuario, repeticiones);
  return { estado: semaforo(ventaja, p), ventaja, p, n, operaciones: k };
}
