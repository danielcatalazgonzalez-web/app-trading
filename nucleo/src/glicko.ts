/**
 * Glicko-2 (Glickman, «Example of the Glicko-2 system», 2013) con peso por partida (spec del hito 8): cada respuesta es
 * una partida del usuario contra el setup. Funciones puras: las usan la API, los scripts y las pruebas.
 */

export const PUNTUACION_INICIAL = 1500;
export const MARGEN_INICIAL = 350;
export const VOLATILIDAD_INICIAL = 0.06;
export const TAU = 0.5;
export const MARGEN_MAXIMO = 350;

/** `margen` es la desviación (RD) y `volatilidad` la σ, las dos en la escala de Glicko. */
export interface Glicko { puntuacion: number; margen: number; volatilidad: number }
/** Una partida contra `rival`: `resultado` de 0 a 1 (1 = gana el jugador) y `peso` (1 por defecto) de lo que cuenta. */
export interface Partida { rival: Glicko; resultado: number; peso?: number }

const ESCALA = 173.7178;
const EPSILON = 0.000001;

const g = (fi: number) => 1 / Math.sqrt(1 + (3 * fi * fi) / (Math.PI * Math.PI));
const esperado = (mu: number, muRival: number, fiRival: number) => 1 / (1 + Math.exp(-g(fiRival) * (mu - muRival)));

/** Un periodo de Glicko-2: con `partidas` vacías (o todas de peso 0) solo crece el margen. */
export function glicko2(j: Glicko, partidas: readonly Partida[]): Glicko {
  const mu = (j.puntuacion - PUNTUACION_INICIAL) / ESCALA;
  const fi = j.margen / ESCALA;
  const sigma = j.volatilidad;

  let inversaV = 0;       // 1/v = Σ w·g²·E·(1−E)
  let suma = 0;           // Σ w·g·(s−E)
  for (const p of partidas) {
    const peso = p.peso ?? 1;
    const gj = g(p.rival.margen / ESCALA);
    const e = esperado(mu, (p.rival.puntuacion - PUNTUACION_INICIAL) / ESCALA, p.rival.margen / ESCALA);
    inversaV += peso * gj * gj * e * (1 - e);
    suma += peso * gj * (p.resultado - e);
  }

  if (inversaV <= 0) return { ...j, margen: Math.min(MARGEN_MAXIMO, Math.sqrt(fi * fi + sigma * sigma) * ESCALA) };

  const v = 1 / inversaV;
  const delta = v * suma;
  const nuevaSigma = nuevaVolatilidad(fi, sigma, v, delta);
  const fiAsterisco = Math.sqrt(fi * fi + nuevaSigma * nuevaSigma);
  const nuevoFi = 1 / Math.sqrt(1 / (fiAsterisco * fiAsterisco) + inversaV);
  const nuevoMu = mu + nuevoFi * nuevoFi * suma;
  return {
    puntuacion: PUNTUACION_INICIAL + nuevoMu * ESCALA,
    margen: Math.min(MARGEN_MAXIMO, nuevoFi * ESCALA),
    volatilidad: nuevaSigma,
  };
}

/** Margen tras `dias` sin jugar: √(φ² + dias·σ²) en la escala de Glicko-2, sin pasar de `MARGEN_MAXIMO`. */
export function envejecer(j: Glicko, dias: number): Glicko {
  if (dias <= 0) return j;
  const fi = j.margen / ESCALA;
  return { ...j, margen: Math.min(MARGEN_MAXIMO, Math.sqrt(fi * fi + dias * j.volatilidad * j.volatilidad) * ESCALA) };
}

/** Paso 5 del documento de Glickman: la nueva σ por el algoritmo de Illinois. */
function nuevaVolatilidad(fi: number, sigma: number, v: number, delta: number): number {
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = fi * fi + v + ex;
    return (ex * (delta * delta - fi * fi - v - ex)) / (2 * d * d) - (x - a) / (TAU * TAU);
  };

  let A = a;
  let B: number;
  if (delta * delta > fi * fi + v) B = Math.log(delta * delta - fi * fi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPSILON) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C;
    fB = fC;
  }
  return Math.exp(A / 2);
}
