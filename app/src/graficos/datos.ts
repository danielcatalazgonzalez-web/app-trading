import {
  type IndicadorGrafico, type Serie, type SetupAntes, type Temporalidad, type Vela, atr, bollinger, ema, macd, rsi, sma,
} from "@app/nucleo";
import type { CandlestickData, HistogramData, LineData, UTCTimestamp } from "lightweight-charts";
import { tiempoVela } from "./tiempo";

export const SEGUNDOS_TF: Record<Temporalidad, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14_400, D1: 86_400 };

export const velasDe = (antes: SetupAntes, tf: Temporalidad): Vela[] => antes.velas[tf] ?? [];

/** Añade el «después»: si su primera vela es la que estaba a medio formar (misma hora), la sustituye. */
export function unirVelas(antes: Vela[], despues: Vela[]): Vela[] {
  const todas = [...antes];
  for (const v of despues) {
    const ultima = todas.at(-1);
    if (ultima && v[0] === ultima[0]) todas[todas.length - 1] = v;
    else if (!ultima || v[0] > ultima[0]) todas.push(v);
  }
  return todas;
}

export function velasGrafico(velas: Vela[], momento: number, desfase: number): CandlestickData<UTCTimestamp>[] {
  return velas.map(([s, open, high, low, close]) => ({ time: tiempoVela(momento, s, desfase), open, high, low, close }));
}

export const tieneVolumen = (velas: Vela[]) => velas.some((v) => v[5] > 0);

export interface LineaPrecio { precio: number; tipo: "entrada" | "objetivo" | "stop"; titulo: string }

/** Nivel 1: stop y objetivo en el lado de la dirección. Nivel 2 (sin dirección): a ambos lados. */
export function lineasPrecio(antes: SetupAntes, nivel: 1 | 2): LineaPrecio[] {
  const entrada: LineaPrecio = { precio: 0, tipo: "entrada", titulo: "Entrada" };
  if (nivel === 2 || !antes.direccion) {
    return [entrada,
      { precio: antes.objetivo, tipo: "objetivo", titulo: "Objetivo compra" }, { precio: -antes.stop, tipo: "stop", titulo: "Stop compra" },
      { precio: -antes.objetivo, tipo: "objetivo", titulo: "Objetivo venta" }, { precio: antes.stop, tipo: "stop", titulo: "Stop venta" }];
  }
  const signo = antes.direccion === "compra" ? 1 : -1;
  return [entrada, { precio: signo * antes.objetivo, tipo: "objetivo", titulo: "Objetivo" }, { precio: -signo * antes.stop, tipo: "stop", titulo: "Stop" }];
}

export interface SerieIndicador {
  clave: string;
  nombre: string;
  panel: boolean;                                     // debajo del precio, en su propio panel
  tipo: "linea" | "histograma";
  datos: (LineData<UTCTimestamp> | HistogramData<UTCTimestamp>)[];
  niveles?: number[];                                 // líneas fijas (RSI 30 y 70)
}

/** Decimales del eje de un indicador en su panel: el RSI (0-100) y el volumen sin decimales; el resto, los del activo. */
export function decimalesIndicador(i: IndicadorGrafico, decimales: number): number {
  return i.tipo === "rsi" || i.tipo === "volumen" ? 0 : decimales;
}

export function claveIndicador(i: IndicadorGrafico): string {
  switch (i.tipo) {
    case "bollinger": return `bollinger-${i.periodo}-${i.desviaciones}`;
    case "macd": return `macd-${i.rapida}-${i.lenta}-${i.senal}`;
    case "volumen": return "volumen";
    default: return `${i.tipo}-${i.periodo}`;
  }
}

export function nombreIndicador(i: IndicadorGrafico): string {
  switch (i.tipo) {
    case "bollinger": return `Bollinger ${i.periodo}-${i.desviaciones}`;
    case "macd": return `MACD ${i.rapida}-${i.lenta}-${i.senal}`;
    case "volumen": return "Volumen";
    default: return `${i.tipo.toUpperCase()} ${i.periodo}`;
  }
}

/** RSI, MACD y ATR van en su panel, debajo; las medias, Bollinger y el volumen (abajo, con su escala), sobre las velas. */
export const esDePanel = (i: IndicadorGrafico) => i.tipo === "rsi" || i.tipo === "macd" || i.tipo === "atr";

function aLinea(serie: Serie, tiempos: UTCTimestamp[]): LineData<UTCTimestamp>[] {
  const datos: LineData<UTCTimestamp>[] = [];
  serie.forEach((v, i) => {
    if (v !== null) datos.push({ time: tiempos[i], value: v });
  });
  return datos;
}

export function seriesIndicador(ind: IndicadorGrafico, velas: Vela[], tiempos: UTCTimestamp[]): SerieIndicador[] {
  const cierres = velas.map((v) => v[4]);
  const clave = claveIndicador(ind);
  const nombre = nombreIndicador(ind);
  const linea = (sufijo: string, extra: string, serie: Serie, panel: boolean): SerieIndicador =>
    ({ clave: `${clave}${sufijo}`, nombre: `${nombre}${extra}`, panel, tipo: "linea", datos: aLinea(serie, tiempos) });
  switch (ind.tipo) {
    case "ema": return [linea("", "", ema(cierres, ind.periodo), false)];
    case "sma": return [linea("", "", sma(cierres, ind.periodo), false)];
    case "bollinger": {
      const b = bollinger(cierres, ind.periodo, ind.desviaciones);
      return [linea("-media", " (media)", b.media, false), linea("-sup", " (superior)", b.sup, false), linea("-inf", " (inferior)", b.inf, false)];
    }
    case "rsi": return [{ ...linea("", "", rsi(cierres, ind.periodo), true), niveles: [30, 70] }];
    case "macd": {
      const m = macd(cierres, ind.rapida, ind.lenta, ind.senal);
      return [{ ...linea("-hist", " (histograma)", m.hist, true), tipo: "histograma" }, linea("-linea", "", m.macd, true), linea("-senal", " (señal)", m.senal, true)];
    }
    case "atr": return [linea("", "", atr(velas.map((v) => v[2]), velas.map((v) => v[3]), cierres, ind.periodo), true)];
    case "volumen": return [{ clave, nombre, panel: false, tipo: "histograma", datos: velas.map((v, i) => ({ time: tiempos[i], value: v[5] })) }];
  }
}

/** Desfase de la vela de esta temporalidad donde se tocó stop u objetivo (el minuto «minutos» tras la entrada). */
export function velaDelToque(velas: Vela[], tf: Temporalidad, minutos: number): number | null {
  const segundo = Math.max(0, (minutos - 1) * 60);
  for (let i = velas.length - 1; i >= 0; i--) {
    if (velas[i][0] <= segundo) return segundo < velas[i][0] + SEGUNDOS_TF[tf] ? velas[i][0] : null;
  }
  return null;
}
