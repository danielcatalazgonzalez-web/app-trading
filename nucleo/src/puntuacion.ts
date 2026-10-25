/**
 * Puntuación (spec del hito 8, §4.1): cada respuesta es una partida del usuario contra el setup, y cada partida pesa
 * según su clase para que se puntúe contra el azar y no contra el acierto a secas. También el conteo del % de aciertos
 * equilibrado, que mide lo mismo. Funciones puras.
 */
import { type Glicko, MARGEN_INICIAL, VOLATILIDAD_INICIAL, glicko2 } from "./glicko";
import { type DecisionRevelada, aciertoDe, rEstrategia } from "./progreso";

/** Setups puntuados que sirven para situar al usuario («Calibrando 7/20»). */
export const CALIBRACION = 20;

export type Dificultad = "facil" | "media" | "dificil";
/** Puntuación inicial de un setup por nivel y dificultad; en el nivel 2, ≈120 puntos más (400·log10 2) por el azar de 1/3. */
export const INICIAL_SETUP: Record<1 | 2, Record<Dificultad, number>> = {
  1: { facil: 1350, media: 1500, dificil: 1650 },
  2: { facil: 1470, media: 1620, dificil: 1770 },
};

/** Nivel 1: la estrategia ganó o perdió. Nivel 2: ganó la compra, ganó la venta o perdieron las dos. */
export type ClaseSetup = "gana" | "pierde" | "compra" | "venta" | "ninguna";

/** Qué parte del catálogo es cada clase en su nivel. Provisional: la simulación (tarea 4) fija los valores. */
export const FRECUENCIAS = {
  1: { gana: 0.4, pierde: 0.6 },
  2: { compra: 0.4, venta: 0.4, ninguna: 0.2 },
};

/** Nivel 1: por la R de la estrategia (ganar es R > 0). Nivel 2: compra si su R > 0, venta si la de la venta > 0, si no ninguna. */
export function claseDe(d: DecisionRevelada): ClaseSetup {
  if (d.nivel === 1) return rEstrategia(d) > 0 ? "gana" : "pierde";
  return d.rCompra > 0 ? "compra" : d.rVenta > 0 ? "venta" : "ninguna";
}

/** 1 / (nº de clases del nivel × frecuencia de la clase): todas las clases pesan lo mismo en total. */
export function pesoDe(nivel: 1 | 2, clase: ClaseSetup, f: typeof FRECUENCIAS = FRECUENCIAS): number {
  const clases: Partial<Record<ClaseSetup, number>> = f[nivel];
  const frecuencia = clases[clase];
  if (!frecuencia) throw new Error(`La clase «${clase}» no existe en el nivel ${nivel}`);
  return 1 / (Object.keys(clases).length * frecuencia);
}

/** Acierto 1, fallo 0 y «Dudo» 0,5. */
export function resultadoDe(d: DecisionRevelada): 0 | 0.5 | 1 {
  const acierto = aciertoDe(d);
  return acierto === null ? 0.5 : acierto ? 1 : 0;
}

export function setupInicial(nivel: 1 | 2, dificultad: Dificultad): Glicko {
  return { puntuacion: INICIAL_SETUP[nivel][dificultad], margen: MARGEN_INICIAL, volatilidad: VOLATILIDAD_INICIAL };
}

/** Una partida del usuario contra el setup, cada uno con su propio periodo; el setup recibe el resultado contrario y el mismo peso. */
export function jugarPartida(u: Glicko, s: Glicko, d: DecisionRevelada, f: typeof FRECUENCIAS = FRECUENCIAS): { usuario: Glicko; setup: Glicko } {
  const resultado = resultadoDe(d);
  const peso = pesoDe(d.nivel, claseDe(d), f);
  return {
    usuario: glicko2(u, [{ rival: s, resultado, peso }]),
    setup: glicko2(s, [{ rival: u, resultado: 1 - resultado, peso }]),
  };
}

/** Del mes: ganadores y perdedores vistos, cuántos ganadores se cogieron y perdedores se evitaron, y las decisiones contadas. */
export interface ConteoAciertos { ganVistos: number; ganCogidos: number; perdVistos: number; perdEvitados: number; decisiones: number }

export const MIN_DECISIONES_ACIERTOS = 100;
export const MIN_GANADORES = 20;
export const MIN_PERDEDORES = 20;

/** Suma una decisión al conteo. Solo cuenta el nivel 1; «Dudo» no suma nada. */
export function sumarAcierto(c: ConteoAciertos, d: DecisionRevelada): ConteoAciertos {
  if (d.nivel !== 1 || d.decision === "dudo") return c;
  const gana = claseDe(d) === "gana";
  return {
    ganVistos: c.ganVistos + (gana ? 1 : 0),
    ganCogidos: c.ganCogidos + (gana && d.decision === "entraria" ? 1 : 0),
    perdVistos: c.perdVistos + (gana ? 0 : 1),
    perdEvitados: c.perdEvitados + (!gana && d.decision === "no_entraria" ? 1 : 0),
    decisiones: c.decisiones + 1,
  };
}

/** (ganadores cogidos ÷ vistos + perdedores evitados ÷ vistos) ÷ 2, en % con 2 decimales; null sin unos o sin otros. */
export function aciertoEquilibrado(c: ConteoAciertos): number | null {
  if (c.ganVistos === 0 || c.perdVistos === 0) return null;
  return Math.round(((c.ganCogidos / c.ganVistos + c.perdEvitados / c.perdVistos) / 2) * 10_000) / 100;
}

export function cumpleAciertos(c: ConteoAciertos): boolean {
  return c.decisiones >= MIN_DECISIONES_ACIERTOS && c.ganVistos >= MIN_GANADORES && c.perdVistos >= MIN_PERDEDORES;
}
