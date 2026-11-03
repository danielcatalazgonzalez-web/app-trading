import type { IndicadorGrafico } from "@app/nucleo";
import { T } from "../textos";

export type Tipo = IndicadorGrafico["tipo"];
type ClaveCampo =
  | "periodo" | "desviaciones" | "rapida" | "lenta" | "senal" | "multiplicador" | "periodoAtr" | "inicio" | "paso" | "maximo" | "factor"
  | "suavizado" | "suavizadoK" | "periodoD" | "k" | "d" | "periodoRsi";

export interface CampoIndicador { clave: ClaveCampo; etiqueta: string; min: number; max: number; decimales: 0 | 1 | 3 }

export type GrupoIndicador = "medias" | "bandas" | "tendencia" | "osciladores" | "volatilidad" | "volumen" | "niveles";

/**
 * Un indicador, descrito una vez (spec del hito 4, §5 y §6): de aquí salen el menú, la clave, el nombre, dónde se
 * dibuja, sus colores y la validación de lo guardado. `porDefecto`: el que puede elegir el invitado; `rapidos`: los
 * habituales, que se ponen de un toque; `campos`: los de «Otro», para poner cualquiera; `corto`: el nombre del chip;
 * `alias`: otros nombres para el buscador (sin tildes, en minúscula); `lineas`: cuántos colores de la paleta usa;
 * `decimalesPanel`: los de su eje si no son los del activo; `relacion`: qué no vale entre campos.
 */
export interface TipoIndicador<K extends Tipo = Tipo> {
  tipo: K; nombre: string; corto: string; grupo: GrupoIndicador; alias: string[];
  porDefecto: Extract<IndicadorGrafico, { tipo: K }>; rapidos: Extract<IndicadorGrafico, { tipo: K }>[]; campos: CampoIndicador[];
  panel: boolean; lineas: number; niveles?: number[]; decimalesPanel?: 0;
  relacion?: (n: Record<string, number>) => string | null;
}

const C = T.graficos.campos;
const campo = (clave: ClaveCampo, etiqueta: string, min: number, max: number, decimales: 0 | 1 | 3 = 0): CampoIndicador =>
  ({ clave, etiqueta, min, max, decimales });
const periodo = campo("periodo", C.periodo, 2, 500);
const medias = <K extends "sma" | "ema" | "wma">(tipo: K, alias: string[]): TipoIndicador<K> => ({
  tipo, nombre: tipo.toUpperCase(), corto: tipo.toUpperCase(), grupo: "medias", alias: ["media", "moving average", ...alias],
  porDefecto: { tipo, periodo: 20 } as Extract<IndicadorGrafico, { tipo: K }>,
  rapidos: [9, 20, 50, 100, 200].map((p) => ({ tipo, periodo: p }) as Extract<IndicadorGrafico, { tipo: K }>),
  campos: [periodo], panel: false, lineas: 1,
});
const conPeriodos = <K extends "rsi" | "atr" | "cci" | "donchian">(tipo: K, periodos: number[], porDefecto: number) => ({
  porDefecto: { tipo, periodo: porDefecto } as Extract<IndicadorGrafico, { tipo: K }>,
  rapidos: periodos.map((p) => ({ tipo, periodo: p }) as Extract<IndicadorGrafico, { tipo: K }>),
  campos: [periodo],
});

export const DEFINICIONES: { [K in Tipo]: TipoIndicador<K> } = {
  sma: medias("sma", ["simple"]),
  ema: medias("ema", ["exponencial"]),
  wma: medias("wma", ["ponderada", "weighted"]),
  bollinger: {
    tipo: "bollinger", nombre: "Bollinger", corto: "Bollinger", grupo: "bandas", alias: ["bandas", "bollinger bands", "bb"],
    porDefecto: { tipo: "bollinger", periodo: 20, desviaciones: 2 }, rapidos: [{ tipo: "bollinger", periodo: 20, desviaciones: 2 }],
    campos: [periodo, campo("desviaciones", C.desviaciones, 0.5, 5, 1)], panel: false, lineas: 3,
  },
  keltner: {
    tipo: "keltner", nombre: "Keltner", corto: "Keltner", grupo: "bandas", alias: ["canal", "keltner channel", "kc"],
    porDefecto: { tipo: "keltner", periodo: 20, multiplicador: 2, periodoAtr: 10 }, rapidos: [{ tipo: "keltner", periodo: 20, multiplicador: 2, periodoAtr: 10 }],
    campos: [periodo, campo("multiplicador", C.multiplicador, 0.5, 5, 1), campo("periodoAtr", C.periodoAtr, 2, 500)], panel: false, lineas: 3,
  },
  donchian: {
    tipo: "donchian", nombre: "Donchian", corto: "Donchian", grupo: "bandas", alias: ["canal", "donchian channel", "dc"],
    ...conPeriodos("donchian", [20, 55], 20), panel: false, lineas: 3,
  },
  sar: {
    tipo: "sar", nombre: "Parabolic SAR", corto: "SAR", grupo: "tendencia", alias: ["parabolic", "psar", "parabolico"],
    porDefecto: { tipo: "sar", inicio: 0.02, paso: 0.02, maximo: 0.2 }, rapidos: [{ tipo: "sar", inicio: 0.02, paso: 0.02, maximo: 0.2 }],
    campos: [campo("inicio", C.inicio, 0.001, 0.5, 3), campo("paso", C.paso, 0.001, 0.5, 3), campo("maximo", C.maximo, 0.01, 1, 3)],
    panel: false, lineas: 1, relacion: (n) => (n.inicio > n.maximo ? T.graficos.inicioMayor : null),
  },
  supertrend: {
    tipo: "supertrend", nombre: "Supertrend", corto: "Supertrend", grupo: "tendencia", alias: ["tendencia", "super trend"],
    porDefecto: { tipo: "supertrend", periodoAtr: 10, factor: 3 },
    rapidos: [{ tipo: "supertrend", periodoAtr: 10, factor: 3 }, { tipo: "supertrend", periodoAtr: 7, factor: 3 }],
    campos: [campo("periodoAtr", C.periodoAtr, 2, 500), campo("factor", C.factor, 0.5, 10, 1)], panel: false, lineas: 0,
  },
  dmi: {
    tipo: "dmi", nombre: "ADX/DMI", corto: "ADX", grupo: "tendencia", alias: ["adx", "dmi", "di", "fuerza", "directional"],
    porDefecto: { tipo: "dmi", periodo: 14, suavizado: 14 }, rapidos: [{ tipo: "dmi", periodo: 14, suavizado: 14 }],
    campos: [campo("periodo", C.periodoDi, 2, 500), campo("suavizado", C.suavizado, 2, 500)], panel: true, lineas: 3, decimalesPanel: 0,
  },
  rsi: {
    tipo: "rsi", nombre: "RSI", corto: "RSI", grupo: "osciladores", alias: ["fuerza relativa", "relative strength"],
    ...conPeriodos("rsi", [7, 14, 21], 14), panel: true, lineas: 1, niveles: [30, 70], decimalesPanel: 0,
  },
  estocastico: {
    tipo: "estocastico", nombre: "Estocástico", corto: "Estocástico", grupo: "osciladores", alias: ["stochastic", "stoch", "estocastico"],
    porDefecto: { tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 },
    rapidos: [{ tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 }, { tipo: "estocastico", periodo: 14, suavizadoK: 3, periodoD: 3 }],
    campos: [periodo, campo("suavizadoK", C.suavizadoK, 1, 100), campo("periodoD", C.periodoD, 1, 100)],
    panel: true, lineas: 2, niveles: [20, 80], decimalesPanel: 0,
  },
  stoch_rsi: {
    tipo: "stoch_rsi", nombre: "Stoch RSI", corto: "Stoch RSI", grupo: "osciladores", alias: ["stochastic rsi", "estocastico rsi", "stoch"],
    porDefecto: { tipo: "stoch_rsi", k: 3, d: 3, periodoRsi: 14, periodo: 14 }, rapidos: [{ tipo: "stoch_rsi", k: 3, d: 3, periodoRsi: 14, periodo: 14 }],
    campos: [campo("k", C.k, 1, 100), campo("d", C.d, 1, 100), campo("periodoRsi", C.periodoRsi, 2, 500), campo("periodo", C.periodoEstocastico, 2, 500)],
    panel: true, lineas: 2, niveles: [20, 80], decimalesPanel: 0,
  },
  macd: {
    tipo: "macd", nombre: "MACD", corto: "MACD", grupo: "osciladores", alias: ["convergencia", "divergencia"],
    porDefecto: { tipo: "macd", rapida: 12, lenta: 26, senal: 9 }, rapidos: [{ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }],
    campos: [campo("rapida", C.rapida, 2, 100), campo("lenta", C.lenta, 3, 200), campo("senal", C.senal, 2, 100)],
    panel: true, lineas: 3, relacion: (n) => (n.rapida >= n.lenta ? T.graficos.rapidaMenor : null),
  },
  cci: {
    tipo: "cci", nombre: "CCI", corto: "CCI", grupo: "osciladores", alias: ["commodity channel", "commodity"],
    ...conPeriodos("cci", [14, 20], 20), panel: true, lineas: 1, niveles: [-100, 100], decimalesPanel: 0,
  },
  atr: {
    tipo: "atr", nombre: "ATR", corto: "ATR", grupo: "volatilidad", alias: ["volatilidad", "rango", "average true range"],
    ...conPeriodos("atr", [7, 14, 21], 14), panel: true, lineas: 1,
  },
  volumen: {
    tipo: "volumen", nombre: "Volumen", corto: "Volumen", grupo: "volumen", alias: ["volume", "vol"],
    porDefecto: { tipo: "volumen" }, rapidos: [{ tipo: "volumen" }], campos: [], panel: false, lineas: 0, decimalesPanel: 0,
  },
  pivotes: {
    tipo: "pivotes", nombre: "Puntos pivote", corto: "Pivotes", grupo: "niveles", alias: ["pivot", "pivotes", "pp", "pivot points"],
    porDefecto: { tipo: "pivotes" }, rapidos: [{ tipo: "pivotes" }], campos: [], panel: false, lineas: 1,
  },
  dia_anterior: {
    tipo: "dia_anterior", nombre: "Día anterior (máximo y mínimo)", corto: "Día anterior", grupo: "niveles",
    alias: ["maximo", "minimo", "ayer", "previous day", "dia anterior"],
    porDefecto: { tipo: "dia_anterior" }, rapidos: [{ tipo: "dia_anterior" }], campos: [], panel: false, lineas: 1,
  },
};

/** Los 18, en el orden del menú (por grupos, spec del hito 4, §6). */
export const TIPOS_INDICADOR: TipoIndicador[] = ([
  "sma", "ema", "wma", "bollinger", "keltner", "donchian", "sar", "supertrend", "dmi", "rsi", "estocastico", "stoch_rsi", "macd", "cci", "atr",
  "volumen", "pivotes", "dia_anterior",
] as const).map((t) => DEFINICIONES[t] as TipoIndicador);

export const definicion = (i: IndicadorGrafico): TipoIndicador => DEFINICIONES[i.tipo] as TipoIndicador;

/** Los grupos del menú, en su orden. */
export const GRUPOS: GrupoIndicador[] = ["medias", "bandas", "tendencia", "osciladores", "volatilidad", "volumen", "niveles"];

const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** Si el indicador sale al buscar (sin mayúsculas ni tildes, en su nombre, su nombre corto, sus alias o su grupo); vacía, todos. */
export function coincide(t: TipoIndicador, busqueda: string): boolean {
  const q = normalizar(busqueda);
  return !q || [t.nombre, t.corto, ...t.alias, T.graficos.grupos[t.grupo]].some((n) => normalizar(n).includes(q));
}

const conComa = (n: number) => String(n).replace(".", ",");

/** Los valores de sus campos, en orden (para la clave y para ordenar los chips). */
export function valoresNumericos(i: IndicadorGrafico): number[] {
  const o = i as unknown as Record<string, number>;
  return definicion(i).campos.map((c) => o[c.clave]);
}

/**
 * Lo que enseña el chip dentro de su fila: solo los valores («20», «12-26-9», «20-2,5»), con el guion del nombre del
 * indicador («MACD 12-26-9»); el punto medio queda para separar indicadores de un conjunto («EMA 21 · 50 · 200»).
 */
export function valoresIndicador(i: IndicadorGrafico): string {
  return valoresNumericos(i).map(conComa).join("-");
}

/** Los valores del formulario de «Otro» para empezar: los del indicador por defecto. */
export function valoresIniciales(t: TipoIndicador): Record<string, string> {
  const base = t.porDefecto as unknown as Record<string, number>;
  return Object.fromEntries(t.campos.map((c) => [c.clave, conComa(base[c.clave])]));
}

/** Si n vale para el campo: dentro de su rango y con sus decimales como mucho. */
function valeCampo(c: CampoIndicador, n: number): boolean {
  const escala = 10 ** c.decimales;   // 2,3 × 10 no da 23 exacto en coma flotante: se compara con su redondeo
  return Number.isFinite(n) && n >= c.min && n <= c.max && Math.abs(n * escala - Math.round(n * escala)) < 1e-9;
}

/** El indicador con lo escrito en «Otro» (admite la coma decimal), o qué no vale. */
export function crearIndicador(tipo: Tipo, valores: Record<string, string>): IndicadorGrafico | { error: string } {
  if (!Object.hasOwn(DEFINICIONES, tipo)) return { error: "" };
  const t = DEFINICIONES[tipo] as TipoIndicador;
  const numeros: Record<string, number> = {};
  for (const c of t.campos) {
    const texto = (valores[c.clave] ?? "").trim().replace(",", ".");
    const n = texto === "" ? Number.NaN : Number(texto);
    if (!valeCampo(c, n)) return { error: T.graficos.campoNoValido(c.etiqueta, c.decimales === 0, conComa(c.min), conComa(c.max)) };
    numeros[c.clave] = n;
  }
  const error = t.relacion?.(numeros);
  if (error) return { error };
  return { tipo, ...numeros } as IndicadorGrafico;
}

/** Si un indicador guardado (preferencias, quizá de otra versión) vale: tipo conocido y cada campo en su rango. */
export function indicadorValido(v: unknown): v is IndicadorGrafico {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  if (typeof o.tipo !== "string" || !Object.hasOwn(DEFINICIONES, o.tipo)) return false;
  const t = DEFINICIONES[o.tipo as Tipo] as TipoIndicador;
  const numeros: Record<string, number> = {};
  for (const c of t.campos) {
    const n = o[c.clave];
    if (typeof n !== "number" || !valeCampo(c, n)) return false;
    numeros[c.clave] = n;
  }
  return !t.relacion?.(numeros);
}
