import type { ColoresAMano, IdTemaGrafico } from "../preferencias";

export interface ColoresGrafico {
  fondo: string;
  cuadricula: string;
  texto: string;
  sube: string;
  baja: string;
  acento: string;       // marco del setup, zona del «después»
  lineas: string[];     // colores de los indicadores, en orden
}

export const TEMAS_GRAFICO: Record<IdTemaGrafico, { nombre: string; claro: ColoresGrafico; oscuro: ColoresGrafico }> = {
  papel: {
    nombre: "Papel y oro",
    claro: { fondo: "#ffffff", cuadricula: "#eef1ef", texto: "#6a7671", sube: "#16866a", baja: "#c0453a", acento: "#b07d12", lineas: ["#b07d12", "#2f6db5", "#8656c0", "#3f4b47"] },
    oscuro: { fondo: "#151c19", cuadricula: "#1b2420", texto: "#85948e", sube: "#38be97", baja: "#e26c5e", acento: "#d8a93e", lineas: ["#d8a93e", "#6fa0e6", "#b18ae8", "#b7c3be"] },
  },
  tradingview: {
    nombre: "TradingView",
    claro: { fondo: "#131722", cuadricula: "#1e222d", texto: "#787b86", sube: "#26a69a", baja: "#ef5350", acento: "#2962ff", lineas: ["#f7c948", "#5b8cff", "#e040fb", "#b2b5be"] },
    oscuro: { fondo: "#131722", cuadricula: "#1e222d", texto: "#787b86", sube: "#26a69a", baja: "#ef5350", acento: "#2962ff", lineas: ["#f7c948", "#5b8cff", "#e040fb", "#b2b5be"] },
  },
  monocromo: {
    nombre: "Monocromo",
    claro: { fondo: "#ffffff", cuadricula: "#f0f0f0", texto: "#777777", sube: "#111111", baja: "#a0a0a0", acento: "#111111", lineas: ["#555555", "#999999", "#333333", "#bbbbbb"] },
    oscuro: { fondo: "#111111", cuadricula: "#1c1c1c", texto: "#9a9a9a", sube: "#f2f2f2", baja: "#6a6a6a", acento: "#f2f2f2", lineas: ["#cccccc", "#888888", "#eeeeee", "#666666"] },
  },
  daltonicos: {
    nombre: "Daltónicos (azul y naranja)",
    claro: { fondo: "#ffffff", cuadricula: "#eef1f5", texto: "#62708a", sube: "#1f6fd1", baja: "#e07b12", acento: "#7a4bd1", lineas: ["#7a4bd1", "#14203a", "#1f6fd1", "#9aa5b8"] },
    oscuro: { fondo: "#10151f", cuadricula: "#1a2130", texto: "#8b97ad", sube: "#5a9cf0", baja: "#f0a04b", acento: "#a883f0", lineas: ["#a883f0", "#d6dcea", "#5a9cf0", "#5f6b82"] },
  },
};

export function coloresGrafico(tema: IdTemaGrafico, aMano: ColoresAMano, oscuro: boolean): ColoresGrafico {
  return { ...TEMAS_GRAFICO[tema][oscuro ? "oscuro" : "claro"], ...aMano };
}
