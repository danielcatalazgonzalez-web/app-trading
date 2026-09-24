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

/** Los de «Papel y oro» (el artefacto), en claro y en oscuro. El usuario los cambia a mano en Ajustes. */
export const COLORES_GRAFICO: { claro: ColoresGrafico; oscuro: ColoresGrafico } = {
  claro: { fondo: "#ffffff", cuadricula: "#eef1ef", texto: "#6a7671", sube: "#16866a", baja: "#c0453a", acento: "#b07d12", lineas: ["#b07d12", "#2f6db5", "#8656c0", "#3f4b47"] },
  oscuro: { fondo: "#151c19", cuadricula: "#1b2420", texto: "#85948e", sube: "#38be97", baja: "#e26c5e", acento: "#d8a93e", lineas: ["#d8a93e", "#6fa0e6", "#b18ae8", "#b7c3be"] },
};

export function coloresGrafico(aMano: ColoresAMano, oscuro: boolean): ColoresGrafico {
  return { ...COLORES_GRAFICO[oscuro ? "oscuro" : "claro"], ...aMano };
}
