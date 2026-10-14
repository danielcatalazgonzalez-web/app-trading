import type { IndicadorGrafico } from "@app/nucleo";
import { T } from "../textos";

type Tipo = IndicadorGrafico["tipo"];
type ClaveCampo = "periodo" | "desviaciones" | "rapida" | "lenta" | "senal";

export interface CampoIndicador { clave: ClaveCampo; etiqueta: string; min: number; max: number; decimales: 0 | 1 }

/**
 * Un indicador del menú: su período por defecto (el que puede elegir el invitado), los habituales, que se ponen de un
 * toque, y los campos de «Otro», para poner cualquiera. El catálogo completo, con colores y plantillas, es del hito 4.
 */
export interface TipoIndicador { tipo: Tipo; nombre: string; porDefecto: IndicadorGrafico; rapidos: IndicadorGrafico[]; campos: CampoIndicador[] }

const periodo: CampoIndicador = { clave: "periodo", etiqueta: T.graficos.campos.periodo, min: 2, max: 500, decimales: 0 };
const medias = (tipo: "sma" | "ema"): TipoIndicador => ({
  tipo, nombre: tipo.toUpperCase(), porDefecto: { tipo, periodo: 20 },
  rapidos: [9, 20, 50, 100, 200].map((p) => ({ tipo, periodo: p })), campos: [periodo],
});

export const TIPOS_INDICADOR: TipoIndicador[] = [
  medias("sma"),
  medias("ema"),
  {
    tipo: "bollinger", nombre: "Bollinger", porDefecto: { tipo: "bollinger", periodo: 20, desviaciones: 2 },
    rapidos: [{ tipo: "bollinger", periodo: 20, desviaciones: 2 }],
    campos: [periodo, { clave: "desviaciones", etiqueta: T.graficos.campos.desviaciones, min: 0.5, max: 5, decimales: 1 }],
  },
  {
    tipo: "rsi", nombre: "RSI", porDefecto: { tipo: "rsi", periodo: 14 },
    rapidos: [7, 14, 21].map((p) => ({ tipo: "rsi", periodo: p })), campos: [periodo],
  },
  {
    tipo: "macd", nombre: "MACD", porDefecto: { tipo: "macd", rapida: 12, lenta: 26, senal: 9 },
    rapidos: [{ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }],
    campos: [
      { clave: "rapida", etiqueta: T.graficos.campos.rapida, min: 2, max: 100, decimales: 0 },
      { clave: "lenta", etiqueta: T.graficos.campos.lenta, min: 3, max: 200, decimales: 0 },
      { clave: "senal", etiqueta: T.graficos.campos.senal, min: 2, max: 100, decimales: 0 },
    ],
  },
  {
    tipo: "atr", nombre: "ATR", porDefecto: { tipo: "atr", periodo: 14 },
    rapidos: [7, 14, 21].map((p) => ({ tipo: "atr", periodo: p })), campos: [periodo],
  },
  { tipo: "volumen", nombre: "Volumen", porDefecto: { tipo: "volumen" }, rapidos: [{ tipo: "volumen" }], campos: [] },
];

const conComa = (n: number) => String(n).replace(".", ",");

/**
 * Lo que enseña el chip dentro de su fila: solo los valores («20», «12-26-9», «20-2,5»), con el guion del nombre del
 * indicador («MACD 12-26-9»); el punto medio queda para separar indicadores de un conjunto («EMA 21 · 50 · 200»).
 */
export function valoresIndicador(i: IndicadorGrafico): string {
  switch (i.tipo) {
    case "bollinger": return `${i.periodo}-${conComa(i.desviaciones)}`;
    case "macd": return `${i.rapida}-${i.lenta}-${i.senal}`;
    case "volumen": return "";
    default: return String(i.periodo);
  }
}

/** Los valores del formulario de «Otro» para empezar: los del indicador por defecto. */
export function valoresIniciales(t: TipoIndicador): Record<string, string> {
  const base = t.porDefecto as unknown as Record<string, number>;
  return Object.fromEntries(t.campos.map((c) => [c.clave, conComa(base[c.clave])]));
}

/** El indicador con lo escrito en «Otro» (admite la coma decimal), o qué no vale. */
export function crearIndicador(tipo: Tipo, valores: Record<string, string>): IndicadorGrafico | { error: string } {
  const t = TIPOS_INDICADOR.find((x) => x.tipo === tipo);
  if (!t) return { error: "" };
  const numeros: Record<string, number> = {};
  for (const c of t.campos) {
    const texto = (valores[c.clave] ?? "").trim().replace(",", ".");
    const n = texto === "" ? Number.NaN : Number(texto);
    const escala = 10 ** c.decimales;   // 2,3 × 10 no da 23 exacto en coma flotante: se compara con su redondeo
    const valido = Number.isFinite(n) && n >= c.min && n <= c.max && Math.abs(n * escala - Math.round(n * escala)) < 1e-9;
    if (!valido) return { error: T.graficos.campoNoValido(c.etiqueta, c.decimales === 0, conComa(c.min), conComa(c.max)) };
    numeros[c.clave] = n;
  }
  if (tipo === "macd" && numeros.rapida >= numeros.lenta) return { error: T.graficos.rapidaMenor };
  return { tipo, ...numeros } as IndicadorGrafico;
}
