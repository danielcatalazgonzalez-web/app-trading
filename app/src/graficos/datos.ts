import {
  type IndicadorGrafico, type NivelDia, type Serie, type SetupAntes, type Temporalidad, type Vela, atr, bollinger, cci, dmi, donchian, ema,
  estocastico, keltner, macd, nivelesDia, parabolicSar, rsi, sma, stochRsi, supertrend, wma,
} from "@app/nucleo";
import type { CandlestickData, HistogramData, LineData, UTCTimestamp, WhitespaceData } from "lightweight-charts";
import { T } from "../textos";
import { tiempoVela } from "./tiempo";
import { definicion, valoresIndicador, valoresNumericos } from "./tipos";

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

/** Velas de antes a la vista al empezar; a su derecha queda un hueco de un tercio de ellas (un cuarto del ancho). */
const VELAS_A_LA_VISTA = 90;

/**
 * Lo que enseña el gráfico (índices de vela): la entrada a tres cuartos del ancho, para ver hacia dónde puede ir y que
 * las etiquetas de entrada, stop y objetivo caigan en el hueco y no tapen la vela del setup. Al revelar, el «después»
 * rellena el hueco sin mover el gráfico; si no cabe, se abre dejando vacío un octavo del ancho (un séptimo de las velas
 * a la vista), para que las etiquetas tampoco tapen las últimas.
 */
export function rangoVisible(antes: number, total: number): { from: number; to: number } {
  const visibles = Math.min(antes, VELAS_A_LA_VISTA);
  const from = antes - visibles;
  return { from, to: Math.max(antes - 1 + Math.round(visibles / 3), total - 1 + Math.round((total - from) / 7)) };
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
  datos: (LineData<UTCTimestamp> | HistogramData<UTCTimestamp> | WhitespaceData<UTCTimestamp>)[];   // sin valor: un hueco
  niveles?: number[];                                 // líneas fijas (RSI 30 y 70)
  estilo?: "puntos";                                  // el SAR: puntos sin línea
  tono?: number;                                      // cuál de los tonos del indicador usa (si no, el de su orden)
  ancho?: 1 | 2;                                      // grosor de la línea (si no, 2)
  titulo?: string;                                    // etiqueta en el eje («PP», «R1»…)
  color?: string;                                     // un color propio, fuera de la paleta (el Supertrend, el de las velas)
  sinEscala?: boolean;                                // no mueve la escala del precio (un R3 lejano aplastaría las velas)
}

/** Decimales del eje de un indicador en su panel: los osciladores de 0 a 100 y el volumen sin decimales; el resto, los del activo. */
export function decimalesIndicador(i: IndicadorGrafico, decimales: number): number {
  return definicion(i).decimalesPanel ?? decimales;
}

/** El tipo y los valores de sus campos («ema-20», «keltner-20-2-10», «pivotes»). */
export function claveIndicador(i: IndicadorGrafico): string {
  return [i.tipo, ...valoresNumericos(i)].join("-");
}

/** «EMA 20», «Bollinger 20-2,5», «SAR 0,02-0,02-0,2», «Pivotes». */
export function nombreIndicador(i: IndicadorGrafico): string {
  const valores = valoresIndicador(i);
  return valores ? `${definicion(i).corto} ${valores}` : definicion(i).corto;
}

/** Un chip de «Indicadores»: un indicador suelto o el conjunto de la estrategia, que se ve y se quita entero. */
export interface GrupoIndicador { clave: string; nombre: string; indicadores: IndicadorGrafico[] }

/**
 * El conjunto de la estrategia (las EMAs 21, 50 y 200 del retroceso) es un indicador: un chip «EMA 21 · 50 · 200»,
 * en el sitio del primero. Si le falta alguno, o es de uno solo, cada indicador va suelto.
 */
export function agruparIndicadores(lista: IndicadorGrafico[], conjunto: readonly IndicadorGrafico[] = []): GrupoIndicador[] {
  const claves = new Set(lista.map(claveIndicador));
  const enConjunto = new Set(conjunto.map(claveIndicador));
  const agrupar = conjunto.length > 1 && [...enConjunto].every((c) => claves.has(c));
  const grupos: GrupoIndicador[] = [];
  for (const i of lista) {
    if (!agrupar || !enConjunto.has(claveIndicador(i))) {
      grupos.push({ clave: claveIndicador(i), nombre: nombreIndicador(i), indicadores: [i] });
    } else if (!grupos.some((g) => g.indicadores.length > 1)) {
      grupos.push({ clave: conjunto.map(claveIndicador).join("+"), nombre: nombreConjunto(conjunto), indicadores: [...conjunto] });
    }
  }
  return grupos;
}

/** «EMA 21 · 50 · 200» si son del mismo tipo; si no, sus nombres seguidos. */
function nombreConjunto(conjunto: readonly IndicadorGrafico[]): string {
  const periodos = conjunto.map((i) => ("periodo" in i && i.tipo !== "bollinger" ? i.periodo : null));
  if (periodos.every((p) => p !== null) && conjunto.every((i) => i.tipo === conjunto[0].tipo)) {
    return `${conjunto[0].tipo.toUpperCase()} ${periodos.join(" · ")}`;
  }
  return conjunto.map(nombreIndicador).join(" · ");
}


/**
 * El color de cada línea, como posición en la paleta: seguidos y sin repetir entre indicadores. Se calcula con la
 * lista entera (antes de quitar ninguno), así que quitar uno no cambia el color de los demás; los chips enseñan los
 * mismos.
 */
export function tonosIndicadores(lista: readonly IndicadorGrafico[]): Record<string, number[]> {
  const tonos: Record<string, number[]> = {};
  let siguiente = 0;
  for (const i of lista) {
    const lineas = definicion(i).lineas;   // el volumen y el Supertrend van del color de las velas: ninguna
    tonos[claveIndicador(i)] = Array.from({ length: lineas }, (_, j) => siguiente + j);
    siguiente += lineas;
  }
  return tonos;
}

/** Los osciladores, el ADX y el ATR van en su panel, debajo; el resto (el volumen, abajo y con su escala), sobre las velas. */
export const esDePanel = (i: IndicadorGrafico) => definicion(i).panel;

function aLinea(serie: Serie, tiempos: UTCTimestamp[]): LineData<UTCTimestamp>[] {
  const datos: LineData<UTCTimestamp>[] = [];
  serie.forEach((v, i) => {
    if (v !== null) datos.push({ time: tiempos[i], value: v });
  });
  return datos;
}

/** Lo que algunos necesitan además de sus velas: la temporalidad y las D1 (niveles del día) y los colores de las velas (Supertrend). */
export interface ContextoIndicador { temporalidad: Temporalidad; d1: Vela[]; colores: { sube: string; baja: string } }

/** Parte del alto de cada panel de indicador: el 27 % del gráfico, pero entre todos como mucho la mitad (que el precio se lea). */
export const fraccionPanel = (paneles: number) => Math.min(0.27, 0.5 / paneles);

const PIVOTES: [NivelDia, string][] = [["pp", "PP"], ["r1", "R1"], ["r2", "R2"], ["r3", "R3"], ["s1", "S1"], ["s2", "S2"], ["s3", "S3"]];

export function seriesIndicador(ind: IndicadorGrafico, velas: Vela[], tiempos: UTCTimestamp[], contexto: ContextoIndicador): SerieIndicador[] {
  const altos = velas.map((v) => v[2]);
  const bajos = velas.map((v) => v[3]);
  const cierres = velas.map((v) => v[4]);
  const clave = claveIndicador(ind);
  const nombre = nombreIndicador(ind);
  const { panel, niveles } = definicion(ind);
  const linea = (sufijo: string, extra: string, serie: Serie): SerieIndicador =>
    ({ clave: `${clave}${sufijo}`, nombre: `${nombre}${extra}`, panel, tipo: "linea", datos: aLinea(serie, tiempos) });
  const conNiveles = (s: SerieIndicador): SerieIndicador => (niveles ? { ...s, niveles } : s);
  // los niveles del día, de la D1 anterior; en D1 no se dibujan (spec del hito 4, §7)
  const delDia = () => (contexto.temporalidad === "D1" ? null : nivelesDia(velas.map((v) => v[0]), contexto.d1));
  const bandas = (b: { media: Serie; sup: Serie; inf: Serie }) =>
    [linea("-media", " (media)", b.media), linea("-sup", " (superior)", b.sup), linea("-inf", " (inferior)", b.inf)];
  switch (ind.tipo) {
    case "ema": return [linea("", "", ema(cierres, ind.periodo))];
    case "sma": return [linea("", "", sma(cierres, ind.periodo))];
    case "wma": return [linea("", "", wma(cierres, ind.periodo))];
    case "bollinger": return bandas(bollinger(cierres, ind.periodo, ind.desviaciones));
    case "keltner": return bandas(keltner(altos, bajos, cierres, ind.periodo, ind.multiplicador, ind.periodoAtr));
    case "donchian": return bandas(donchian(altos, bajos, ind.periodo));
    case "sar": return [{ ...linea("", "", parabolicSar(altos, bajos, cierres, ind.inicio, ind.paso, ind.maximo)), estilo: "puntos" }];
    case "supertrend": {
      // dos tramos, como en TradingView: el alcista (por debajo del precio, del color de las velas que suben) y el
      // bajista; cada uno con un hueco donde manda el otro, para que al cambiar de lado ninguna línea cruce el precio
      const st = supertrend(altos, bajos, cierres, ind.periodoAtr, ind.factor);
      const tramo = (alcista: boolean): SerieIndicador => ({
        clave: `${clave}-${alcista ? "alcista" : "bajista"}`, nombre: `${nombre}${alcista ? " (alcista)" : " (bajista)"}`, panel, tipo: "linea",
        color: alcista ? contexto.colores.sube : contexto.colores.baja,
        datos: st.linea.map((v, i) => (v !== null && st.alcista[i] === alcista ? { time: tiempos[i], value: v } : { time: tiempos[i] })),
      });
      return [tramo(true), tramo(false)];
    }
    case "dmi": {
      const d = dmi(altos, bajos, cierres, ind.periodo, ind.suavizado);
      return [linea("-mas", " (+DI)", d.mas), linea("-menos", " (−DI)", d.menos), linea("-adx", "", d.adx)];
    }
    case "rsi": return [conNiveles(linea("", "", rsi(cierres, ind.periodo)))];
    case "estocastico": {
      const e = estocastico(altos, bajos, cierres, ind.periodo, ind.suavizadoK, ind.periodoD);
      return [conNiveles(linea("-k", " (%K)", e.k)), linea("-d", " (%D)", e.d)];
    }
    case "stoch_rsi": {
      const e = stochRsi(cierres, ind.k, ind.d, ind.periodoRsi, ind.periodo);
      return [conNiveles(linea("-k", " (K)", e.k)), linea("-d", " (D)", e.d)];
    }
    case "macd": {
      const m = macd(cierres, ind.rapida, ind.lenta, ind.senal);
      return [{ ...linea("-hist", " (histograma)", m.hist), tipo: "histograma" }, linea("-linea", "", m.macd), linea("-senal", " (señal)", m.senal)];
    }
    case "cci": return [conNiveles(linea("", "", cci(altos, bajos, cierres, ind.periodo)))];
    case "atr": return [linea("", "", atr(altos, bajos, cierres, ind.periodo))];
    case "volumen": return [{ clave, nombre, panel: false, tipo: "histograma", datos: velas.map((v, i) => ({ time: tiempos[i], value: v[5] })) }];
    case "pivotes": {
      const n = delDia();
      return n ? PIVOTES.map(([k, titulo], j) => ({ ...linea(`-${k}`, ` (${titulo})`, n[k]), tono: 0, ancho: j === 0 ? 2 : 1, titulo, sinEscala: true })) : [];
    }
    case "dia_anterior": {
      const n = delDia();
      return n ? [
        { ...linea("-maximo", " (máximo)", n.maximo), tono: 0, ancho: 1, titulo: T.graficos.maxDiaAnterior, sinEscala: true },
        { ...linea("-minimo", " (mínimo)", n.minimo), tono: 0, ancho: 1, titulo: T.graficos.minDiaAnterior, sinEscala: true },
      ] : [];
    }
    default: {
      const nunca: never = ind;   // un tipo nuevo sin dibujar no compila
      return nunca;
    }
  }
}

/**
 * El «después» hasta la vela del toque, incluida: tras el stop o el objetivo la operación ya acabó, y seguir dibujando
 * haría pensar que sigue abierta. Sin toque (se cerró por tiempo) o con el toque más allá de lo que hay, entero.
 */
export function recortarAlToque(despues: Vela[], tf: Temporalidad, minutos: number | null): Vela[] {
  if (minutos === null) return despues;
  const t = velaDelToque(despues, tf, minutos);
  const fin = t === null ? -1 : despues.findIndex((v) => v[0] === t);
  return fin < 0 ? despues : despues.slice(0, fin + 1);
}

/** Desfase de la vela de esta temporalidad donde se tocó stop u objetivo (el minuto «minutos» tras la entrada). */
export function velaDelToque(velas: Vela[], tf: Temporalidad, minutos: number): number | null {
  const segundo = Math.max(0, (minutos - 1) * 60);
  for (let i = velas.length - 1; i >= 0; i--) {
    if (velas[i][0] <= segundo) return segundo < velas[i][0] + SEGUNDOS_TF[tf] ? velas[i][0] : null;
  }
  return null;
}
