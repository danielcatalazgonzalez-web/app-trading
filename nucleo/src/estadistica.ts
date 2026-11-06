/** Medición frente al azar (spec §4.10). p = proporción de repeticiones al azar que igualan o superan al usuario. */
// Los sorteos siguen la secuencia de mulberry32(SEMILLA) (./aleatorio), escrita en línea por coste: ver pNivel1.

export const MIN_DECISIONES = 30;
export const MIN_OPERACIONES = 10;
export const REPETICIONES = 10_000;
export const SEMILLA = 20260922;
const TOLERANCIA = 1e-9;

/** Mínimos y umbral del verde: los del examen (spec §4.10) o los del mapa de tu ojo, más exigente con el verde. */
export interface Umbrales {
  minDecisiones: number;
  minOperaciones: number;
  pVerde: number;
}
export const UMBRALES_EXAMEN: Umbrales = { minDecisiones: MIN_DECISIONES, minOperaciones: MIN_OPERACIONES, pVerde: 0.05 };
/** En el mapa, `pVerde` es para todas las casillas juntas: se reparte entre ellas con Holm-Bonferroni (progreso.ts). */
export const UMBRALES_MAPA: Umbrales = { minDecisiones: 20, minOperaciones: MIN_OPERACIONES, pVerde: 0.05 };

export type Estado = "datos_insuficientes" | "sin_filtrar" | "verde" | "amarillo" | "rojo";

export interface Veredicto {
  estado: Estado;
  ventaja: number | null;   // en R por operación, frente al azar
  p: number | null;         // probabilidad de que sea suerte
  n: number;                // decisiones
  operaciones: number;
}

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function semaforo(ventaja: number, p: number, pVerde = 0.05): Estado {
  if (ventaja > 0 && p < pVerde) return "verde";
  if (ventaja > 0 && p < 0.2) return "amarillo";
  return "rojo";
}

/*
 * Coste (el cierre de un examen tiene 10 ms de CPU en el Worker): mulberry32 va escrito en línea, con el estado en
 * `estadoAzar`, y cada repetición es una función aparte, que V8 optimiza enseguida (un bucle largo tarda más).
 * La secuencia es exactamente la de `mulberry32(SEMILLA)`, así que la p no cambia (test/estadistica-coste.test.ts).
 */
let estadoAzar = 0;

/** Una repetición del nivel 1: Fisher-Yates parcial de m elementos; devuelve la suma de los elegidos. */
function repeticion1(valores: Float64Array, m: number, n: number): number {
  let estado = estadoAzar;
  let s = 0;
  for (let j = 0; j < m; j++) {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const x = j + Math.floor((((t ^ (t >>> 14)) >>> 0) * (n - j)) / 4294967296);
    const v = valores[j];
    valores[j] = valores[x];
    valores[x] = v;
    s += valores[j];
  }
  estadoAzar = estado;
  return s;
}

/** Nivel 1: probabilidad de que k setups elegidos al azar (sin repetir) sumen al menos sumaUsuario. */
export function pNivel1(rs: number[], k: number, sumaUsuario: number, repeticiones = REPETICIONES): number {
  const n = rs.length;
  const total = suma(rs);
  const m = Math.min(k, n - k);          // se sortea el grupo más pequeño: los elegidos o los descartados
  const complemento = m !== k;
  const valores = Float64Array.from(rs);
  estadoAzar = SEMILLA | 0;
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) {
    const s = repeticion1(valores, m, n);
    if ((complemento ? total - s : s) >= sumaUsuario - TOLERANCIA) alcanzan++;
  }
  return alcanzan / repeticiones;
}

export function veredictoNivel1(decisiones: { entro: boolean; r: number }[], repeticiones = REPETICIONES,
                                umbrales: Umbrales = UMBRALES_EXAMEN): Veredicto {
  const n = decisiones.length;
  const elegidos = decisiones.filter((d) => d.entro).map((d) => d.r);
  const k = elegidos.length;
  const sinVeredicto = (estado: Estado): Veredicto => ({ estado, ventaja: null, p: null, n, operaciones: k });
  if (n < umbrales.minDecisiones) return sinVeredicto("datos_insuficientes");
  if (k === 0 || k === n) return sinVeredicto("sin_filtrar");
  if (k < umbrales.minOperaciones) return sinVeredicto("datos_insuficientes");
  const rs = decisiones.map((d) => d.r);
  const sumaUsuario = suma(elegidos);
  const ventaja = sumaUsuario / k - suma(rs) / n;
  const p = pNivel1(rs, k, sumaUsuario, repeticiones);
  return { estado: semaforo(ventaja, p, umbrales.pVerde), ventaja, p, n, operaciones: k };
}

export interface Operacion2 {
  eleccion: "compra" | "venta" | null;   // null = no operar
  rCompra: number;
  rVenta: number;
}

/**
 * Una repetición del nivel 2. Cada número de 32 bits decide 32 operaciones (bit j: compra si es 1); aquí se toman
 * de 8 en 8, y `tabla` tiene ya la suma de cada grupo de 8 para los 256 valores posibles de esos 8 bits.
 */
function repeticion2(tabla: Float64Array, grupos: number): number {
  let estado = estadoAzar;
  let bits = 0;
  let s = 0;
  for (let g = 0; g < grupos; g++) {
    if ((g & 3) === 0) {
      estado = (estado + 0x6d2b79f5) | 0;
      let t = estado;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      bits = t ^ (t >>> 14);
    }
    s += tabla[(g << 8) | ((bits >>> ((g & 3) << 3)) & 255)];
  }
  estadoAzar = estado;
  return s;
}

/** Nivel 2: probabilidad de que elegir compra o venta al azar (50 %) sume al menos sumaUsuario. */
export function pNivel2(ops: Operacion2[], sumaUsuario: number, repeticiones = REPETICIONES): number {
  const m = ops.length;
  const grupos = Math.ceil(m / 8);
  const tabla = new Float64Array(grupos * 256);
  for (let g = 0; g < grupos; g++) {
    for (let b = 0; b < 256; b++) {
      let s = 0;
      for (let j = 0; j < 8 && g * 8 + j < m; j++) s += (b >> j) & 1 ? ops[g * 8 + j].rCompra : ops[g * 8 + j].rVenta;
      tabla[(g << 8) | b] = s;
    }
  }
  estadoAzar = SEMILLA | 0;
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) if (repeticion2(tabla, grupos) >= sumaUsuario - TOLERANCIA) alcanzan++;
  return alcanzan / repeticiones;
}

export function veredictoNivel2(decisiones: Operacion2[], repeticiones = REPETICIONES, umbrales: Umbrales = UMBRALES_EXAMEN): Veredicto {
  const n = decisiones.length;
  const ops = decisiones.filter((d) => d.eleccion !== null);
  if (n < umbrales.minDecisiones || ops.length < umbrales.minOperaciones) {
    return { estado: "datos_insuficientes", ventaja: null, p: null, n, operaciones: ops.length };
  }
  const sumaUsuario = suma(ops.map((o) => (o.eleccion === "compra" ? o.rCompra : o.rVenta)));
  const referencia = suma(ops.map((o) => (o.rCompra + o.rVenta) / 2));
  const ventaja = (sumaUsuario - referencia) / ops.length;
  const p = pNivel2(ops, sumaUsuario, repeticiones);
  return { estado: semaforo(ventaja, p, umbrales.pVerde), ventaja, p, n, operaciones: ops.length };
}
