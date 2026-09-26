import type { ColoresAMano } from "../preferencias";

export interface ColoresGrafico {
  fondo: string;
  cuadricula: string;
  texto: string;
  sube: string;
  baja: string;
  acento: string;       // marco del setup, zona del «después»
  lineas: string[];     // colores de los indicadores, en orden
}

/**
 * Los del estilo editorial, en claro y en oscuro: velas en verde y rojo apagados, acento en tinta e indicadores
 * en negro, gris y dos tonos sobrios que se distinguen entre sí. El usuario los cambia a mano en Ajustes.
 */
export const COLORES_GRAFICO: { claro: ColoresGrafico; oscuro: ColoresGrafico } = {
  claro: { fondo: "#ffffff", cuadricula: "#f1f1f1", texto: "#6b6b6b", sube: "#3f7d63", baja: "#a8534a", acento: "#0a0a0a", lineas: ["#0a0a0a", "#8a8a8a", "#5b7bb5", "#a07c4a"] },
  oscuro: { fondo: "#141414", cuadricula: "#1e1e1e", texto: "#8f8f8f", sube: "#6fb393", baja: "#d27b70", acento: "#f5f5f5", lineas: ["#f5f5f5", "#8f8f8f", "#8fa9dd", "#c9a877"] },
};

export function coloresGrafico(aMano: ColoresAMano, oscuro: boolean): ColoresGrafico {
  return { ...COLORES_GRAFICO[oscuro ? "oscuro" : "claro"], ...aMano };
}
