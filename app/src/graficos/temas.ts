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
 * en negro, gris y seis tonos sobrios que se distinguen entre sí y de las velas (ni verdes ni rojos): con cuenta se
 * ponen varias medias a la vez. El usuario cambia las velas y el fondo a mano en Ajustes.
 */
export const COLORES_GRAFICO: { claro: ColoresGrafico; oscuro: ColoresGrafico } = {
  claro: { fondo: "#ffffff", cuadricula: "#f1f1f1", texto: "#6b6b6b", sube: "#3f7d63", baja: "#a8534a", acento: "#0a0a0a", lineas: ["#0a0a0a", "#8a8a8a", "#5b7bb5", "#a07c4a", "#7e5fae", "#2f8a9a", "#b08a1e", "#b5548c"] },
  oscuro: { fondo: "#0c0c0c", cuadricula: "#171717", texto: "#9e9e9e", sube: "#6fb393", baja: "#d27b70", acento: "#fafafa", lineas: ["#fafafa", "#9e9e9e", "#8fa9dd", "#c9a877", "#b79fd8", "#74c3d1", "#e3c26b", "#e29bc6"] },
};

export function coloresGrafico(aMano: ColoresAMano, oscuro: boolean): ColoresGrafico {
  return { ...COLORES_GRAFICO[oscuro ? "oscuro" : "claro"], ...aMano };
}
