import { type CategoriaVentaja, type Dimension, ESTRATEGIAS, type IdEstrategia } from "@app/nucleo";
import type { FiltrosElegidos } from "../preferencias";
import { T } from "../textos";

/** Filtros de Entrenamiento para practicar una categoría (el botón «Practicar esto» de la revisión). */
export function filtrosParaPracticar(c: Pick<CategoriaVentaja, "dimension" | "valor">): Partial<FiltrosElegidos> {
  switch (c.dimension) {
    case "activo": return { activos: [c.valor] };
    case "dificultad": return { dificultades: [c.valor] };
    case "tendencia": return { tendencias: [c.valor] };
    case "volatilidad": return { volatilidades: [c.valor] };
    case "sesion": return { sesiones: [c.valor] };
    case "estrategia": {
      const indicadores = ESTRATEGIAS[c.valor as IdEstrategia]?.indicadores ?? [];
      return { indicadores: indicadores.length ? [...indicadores] : ["solo_precio"] };
    }
  }
}

/** «Activo: Oro», «Estrategia: Rebote de RSI», «Dificultad: Difícil»… */
export function etiquetaCategoria(dimension: Dimension, valor: string, nombresActivos: Record<string, string>): string {
  return `${T.dimensiones[dimension]}: ${etiquetaValor(dimension, valor, nombresActivos)}`;
}

/** Solo el valor legible: «Oro», «Rebote de RSI», «Difícil»… */
export function etiquetaValor(dimension: Dimension, valor: string, nombresActivos: Record<string, string>): string {
  const valores: Record<Dimension, string | undefined> = {
    activo: nombresActivos[valor],
    estrategia: ESTRATEGIAS[valor as IdEstrategia]?.nombre,
    tendencia: T.filtros.tendencias[valor],
    volatilidad: T.filtros.volatilidades[valor],
    sesion: T.filtros.sesiones[valor],
    dificultad: T.filtros.dificultades[valor],
  };
  return valores[dimension] ?? valor;
}
