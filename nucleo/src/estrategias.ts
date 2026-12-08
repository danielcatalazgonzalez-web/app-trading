/** Las 6 estrategias de la fábrica (fabrica/src/fabrica/estrategias.py), con lo que la app necesita para mostrarlas. */
import type { Temporalidad } from "./tipos";

export type IdEstrategia = "cruce_medias" | "rebote_rsi" | "cruce_macd" | "bollinger" | "ruptura_rango" | "retroceso_tendencia";
export type IndicadorFiltro = "EMA" | "RSI" | "MACD" | "Bollinger";
export type OpcionIndicador = IndicadorFiltro | "solo_precio";

export type IndicadorGrafico =
  | { tipo: "ema" | "sma"; periodo: number }
  | { tipo: "bollinger"; periodo: number; desviaciones: number }
  | { tipo: "rsi"; periodo: number }
  | { tipo: "macd"; rapida: number; lenta: number; senal: number }
  | { tipo: "atr"; periodo: number }
  | { tipo: "volumen" }
  // los del hito 4 (spec 2026-11-03-hito-4-indicadores-design.md, §6)
  | { tipo: "wma"; periodo: number }
  | { tipo: "keltner"; periodo: number; multiplicador: number; periodoAtr: number }
  | { tipo: "donchian"; periodo: number }
  | { tipo: "sar"; inicio: number; paso: number; maximo: number }
  | { tipo: "supertrend"; periodoAtr: number; factor: number }
  | { tipo: "dmi"; periodo: number; suavizado: number }
  | { tipo: "estocastico"; periodo: number; suavizadoK: number; periodoD: number }
  | { tipo: "stoch_rsi"; k: number; d: number; periodoRsi: number; periodo: number }
  | { tipo: "cci"; periodo: number }
  | { tipo: "pivotes" }
  | { tipo: "dia_anterior" };

export interface Estrategia {
  id: IdEstrategia;
  nombre: string;
  ratio: number;
  indicadores: IndicadorFiltro[];   // los que usa, para el filtro por indicadores
  rebote: boolean;                  // opera contra el movimiento reciente (afecta a la dificultad)
  grafico: IndicadorGrafico[];      // lo que se carga solo en los gráficos
  porQue: { compra: string; venta: string };
}

const ema = (periodo: number): IndicadorGrafico => ({ tipo: "ema", periodo });

export const ESTRATEGIAS: Record<IdEstrategia, Estrategia> = {
  cruce_medias: {
    id: "cruce_medias", nombre: "Cruce de medias", ratio: 1.5, indicadores: ["EMA"], rebote: false,
    grafico: [ema(9), ema(21), ema(50)],
    porQue: {
      compra: "La EMA 9 cruzó por encima de la 21 con el precio por encima de la EMA 50.",
      venta: "La EMA 9 cruzó por debajo de la 21 con el precio por debajo de la EMA 50.",
    },
  },
  rebote_rsi: {
    id: "rebote_rsi", nombre: "Rebote de RSI", ratio: 1.2, indicadores: ["RSI"], rebote: true,
    grafico: [{ tipo: "rsi", periodo: 14 }],
    porQue: {
      compra: "El RSI 14 volvió a subir por encima de 30 después de estar en sobreventa.",
      venta: "El RSI 14 volvió a bajar de 70 después de estar en sobrecompra.",
    },
  },
  cruce_macd: {
    id: "cruce_macd", nombre: "Cruce de MACD", ratio: 1.5, indicadores: ["MACD"], rebote: false,
    grafico: [{ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }],
    porQue: {
      compra: "La línea MACD (12, 26, 9) cruzó por encima de su línea de señal.",
      venta: "La línea MACD (12, 26, 9) cruzó por debajo de su línea de señal.",
    },
  },
  bollinger: {
    id: "bollinger", nombre: "Bollinger", ratio: 1.2, indicadores: ["Bollinger"], rebote: true,
    grafico: [{ tipo: "bollinger", periodo: 20, desviaciones: 2 }],
    porQue: {
      compra: "Una vela cerró por debajo de la banda inferior y la siguiente volvió dentro: rebote hacia la media.",
      venta: "Una vela cerró por encima de la banda superior y la siguiente volvió dentro: rebote hacia la media.",
    },
  },
  ruptura_rango: {
    id: "ruptura_rango", nombre: "Ruptura de rango", ratio: 2.0, indicadores: [], rebote: false,
    grafico: [],
    porQue: {
      compra: "El precio cerró por encima del máximo de las 20 velas anteriores.",
      venta: "El precio cerró por debajo del mínimo de las 20 velas anteriores.",
    },
  },
  retroceso_tendencia: {
    id: "retroceso_tendencia", nombre: "Retroceso en tendencia", ratio: 1.5, indicadores: ["EMA"], rebote: false,
    grafico: [ema(21), ema(50), ema(200)],
    porQue: {
      compra: "Con la EMA 50 por encima de la 200, el precio tocó la EMA 21 y cerró rebotando al alza.",
      venta: "Con la EMA 50 por debajo de la 200, el precio tocó la EMA 21 y cerró rebotando a la baja.",
    },
  },
};

/** Estrategias que usan al menos uno de los indicadores elegidos y ninguno más; «solo precio» es la ruptura. */
export function estrategiasPorIndicadores(elegidos: readonly OpcionIndicador[]): IdEstrategia[] {
  const conjunto = new Set(elegidos);
  return Object.values(ESTRATEGIAS)
    .filter((e) => (e.indicadores.length === 0 ? conjunto.has("solo_precio") : e.indicadores.every((i) => conjunto.has(i))))
    .map((e) => e.id);
}

/** Temporalidad en la que se detecta el setup (config.py de la fábrica). */
export const TF_ENTRADA: Record<"intradia" | "swing", Temporalidad> = { intradia: "M5", swing: "H1" };

/**
 * Temporalidad del contexto (tendencia, volatilidad, sesión) que etiqueta la fábrica: `tf_contexto` en `ESTILOS` de
 * fabrica/src/fabrica/config.py. Si cambia allí, cambiarlo aquí.
 */
export const TF_CONTEXTO: Record<"intradia" | "swing", Temporalidad> = { intradia: "H1", swing: "D1" };
