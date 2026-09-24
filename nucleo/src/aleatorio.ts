/** Generador pseudoaleatorio reproducible (mulberry32): misma semilla, misma secuencia. */
export function mulberry32(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Números reales en [0, 1) a partir de mulberry32. */
export function crearAleatorio(semilla: number): () => number {
  const siguiente = mulberry32(semilla);
  return () => siguiente() / 4294967296;
}
