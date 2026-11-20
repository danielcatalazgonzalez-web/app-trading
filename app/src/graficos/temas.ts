import type { ColoresAMano } from "../preferencias";

export interface ColoresGrafico {
  fondo: string;
  cuadricula: string;
  texto: string;
  sube: string;
  baja: string;
  acento: string;       // marco del setup, zona del «después»
  etiquetaEntrada: string;  // relleno de la etiqueta de la entrada en el eje (hundido)
  textoEntrada: string;     // su texto (tinta-2)
  lineas: string[];     // colores de los indicadores, en orden
}

/**
 * Los de «Tinta y mercado» (DESIGN.md, tabla del gráfico), en claro y en oscuro: velas en verde azulado y rojo anaranjado, acento en tinta e indicadores
 * en negro, gris y seis tonos sobrios que se distinguen entre sí y de las velas (ni verdes ni rojos): con cuenta se
 * ponen varias medias a la vez. El usuario cambia las velas y el fondo a mano en Ajustes.
 */
export const COLORES_GRAFICO: { claro: ColoresGrafico; oscuro: ColoresGrafico } = {
  claro: { fondo: "#ffffff", cuadricula: "#f1efec", texto: "#66635e", sube: "#04736a", baja: "#b34121", acento: "#161310", etiquetaEntrada: "#f1efec", textoEntrada: "#3f3d38", lineas: ["#161310", "#66635e", "#5b7bb5", "#a07c4a", "#7e5fae", "#263d97", "#b08a1e", "#b5548c"] },
  oscuro: { fondo: "#171614", cuadricula: "#22201d", texto: "#b7b4af", sube: "#7ae3d6", baja: "#fe9376", acento: "#f6f5f2", etiquetaEntrada: "#22201d", textoEntrada: "#d9d7d3", lineas: ["#f6f5f2", "#b7b4af", "#8fa9dd", "#c9a877", "#b79fd8", "#6b8cee", "#e3c26b", "#e29bc6"] },
};

/** El preajuste «Colores para daltónicos» (DESIGN.md): azul y naranja para las velas, como los tokens de la interfaz. */
export const VELAS_DALTONICO: { claro: Pick<ColoresGrafico, "sube" | "baja">; oscuro: Pick<ColoresGrafico, "sube" | "baja"> } = {
  claro: { sube: "#0060a6", baja: "#ad5004" },
  oscuro: { sube: "#69c1fc", baja: "#fb9f44" },
};

/** El tema del gráfico: el del modo, con las velas del preajuste para daltónicos si está activo; los colores a mano ganan. */
export function coloresGrafico(aMano: ColoresAMano, oscuro: boolean, daltonico = false): ColoresGrafico {
  const modo = oscuro ? "oscuro" : "claro";
  return { ...COLORES_GRAFICO[modo], ...(daltonico ? VELAS_DALTONICO[modo] : {}), ...aMano };
}

/** El `sobre-color` de DESIGN.md en hexadecimal: papel en claro, suelo en oscuro. */
export const SOBRE_COLOR = { claro: "#ffffff", oscuro: "#0d0c0a" } as const;

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * El texto de una etiqueta de precio rellena (objetivo o stop, DESIGN.md: «sobre-color»): el claro o el oscuro, el que
 * más contraste dé con el relleno. Con los colores de la app sale lo mismo que el token; con unas velas elegidas a mano,
 * sigue leyéndose.
 */
export function textoSobre(relleno: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(relleno)) return SOBRE_COLOR.claro;
  const l = luminancia(relleno);
  const contraste = (otra: number) => (Math.max(l, otra) + 0.05) / (Math.min(l, otra) + 0.05);
  return contraste(luminancia(SOBRE_COLOR.claro)) >= contraste(luminancia(SOBRE_COLOR.oscuro)) ? SOBRE_COLOR.claro : SOBRE_COLOR.oscuro;
}
