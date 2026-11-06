/**
 * Progreso y revisión del examen (spec del hito 5, §6, §7 y §10): categorías de cada decisión, ventaja frente
 * al azar, mapa de tu ojo, puntos fuertes y débiles, revisión de un examen y percentil frente a otros exámenes.
 */
import {
  type Operacion2, type Umbrales, UMBRALES_EXAMEN, UMBRALES_MAPA, type Veredicto, semaforo, veredictoNivel1, veredictoNivel2,
} from "./estadistica";

export type Dimension = "activo" | "estrategia" | "tendencia" | "volatilidad" | "sesion" | "dificultad";
export const DIMENSIONES: readonly Dimension[] = ["activo", "estrategia", "tendencia", "volatilidad", "sesion", "dificultad"];
export type CategoriasSetup = Record<Dimension, string>;

/** Una decisión cuyo resultado ya conoce el usuario (Entrenamiento o examen cerrado). */
export interface DecisionRevelada {
  id?: number;
  setup: string;
  nivel: 1 | 2;
  decision: string;
  direccion: "compra" | "venta";   // la de la estrategia
  rCompra: number;
  rVenta: number;
  categorias: CategoriasSetup;
  fecha?: string;
}

export interface CategoriaVentaja {
  dimension: Dimension;
  valor: string;
  decisiones: number;
  ventaja: number;
}

export interface CeldaMapa {
  dimension: Dimension;
  valor: string;
  decisiones: number;
  faltan: number;
  veredicto: Veredicto | null;
}

export interface RevisionExamen {
  nivel: 1 | 2;
  tamano: number;
  respondidas: number;
  completa: boolean;
  veredicto: Veredicto;
  rMedia: number | null;
  dudas: { total: number; ganaron: number; perdieron: number } | null;
  fuerte: CategoriaVentaja | null;
  debil: CategoriaVentaja | null;
  setups: { setup: string; decision: string; r: number | null; acierto: boolean | null }[];
}

export const MIN_FUERTE = 8;
export const MIN_COMPARABLES = 50;

const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** La R de la estrategia del setup (la de su dirección), decida lo que decida el usuario. */
export const rEstrategia = (d: DecisionRevelada) => (d.direccion === "compra" ? d.rCompra : d.rVenta);
const entrada1 = (d: DecisionRevelada) => ({ entro: d.decision === "entraria", r: rEstrategia(d) });
const operacion2 = (d: DecisionRevelada): Operacion2 =>
  ({ eleccion: d.decision === "compra" || d.decision === "venta" ? d.decision : null, rCompra: d.rCompra, rVenta: d.rVenta });

export function veredictoDe(ds: DecisionRevelada[], nivel: 1 | 2, umbrales: Umbrales = UMBRALES_EXAMEN): Veredicto {
  return nivel === 1 ? veredictoNivel1(ds.map(entrada1), undefined, umbrales) : veredictoNivel2(ds.map(operacion2), undefined, umbrales);
}

/** La ventaja del veredicto, sin mínimos ni valor p (indicio para puntos fuertes y débiles). */
export function ventajaDe(ds: DecisionRevelada[], nivel: 1 | 2): number | null {
  if (nivel === 1) {
    const todas = ds.map(entrada1);
    const elegidas = todas.filter((e) => e.entro).map((e) => e.r);
    if (elegidas.length === 0 || elegidas.length === todas.length) return null;
    return media(elegidas) - media(todas.map((e) => e.r));
  }
  const ops = ds.map(operacion2).filter((o) => o.eleccion !== null);
  if (ops.length === 0) return null;
  return media(ops.map((o) => (o.eleccion === "compra" ? o.rCompra : o.rVenta))) - media(ops.map((o) => (o.rCompra + o.rVenta) / 2));
}

/**
 * La decisión que la API apunta a cada setup de un examen cerrado sin contestarlo (spec del 2026-10-29, cambio del
 * 2026-10-31): cuenta como fallado en el % y en la puntuación, así saltarse los difíciles no compensa.
 */
export const SIN_RESPUESTA = "sin_respuesta";

export function aciertoDe(d: DecisionRevelada): boolean | null {
  if (d.decision === SIN_RESPUESTA) return false;
  if (d.nivel === 1) {
    if (d.decision === "dudo") return null;
    const r = rEstrategia(d);
    return d.decision === "entraria" ? r > 0 : r < 0;
  }
  if (d.decision === "no_operar") return d.rCompra <= 0 && d.rVenta <= 0;
  return (d.decision === "compra" ? d.rCompra : d.rVenta) > 0;
}

export function rMostrada(d: DecisionRevelada): number | null {
  if (d.nivel === 1) return rEstrategia(d);
  if (d.decision === "compra") return d.rCompra;
  if (d.decision === "venta") return d.rVenta;
  return null;
}

/** Decisiones agrupadas por categoría, en el orden de DIMENSIONES y, dentro de cada una, por valor. */
function porCategoria(ds: DecisionRevelada[]): { dimension: Dimension; valor: string; ds: DecisionRevelada[] }[] {
  const grupos: { dimension: Dimension; valor: string; ds: DecisionRevelada[] }[] = [];
  for (const dimension of DIMENSIONES) {
    const valores = new Map<string, DecisionRevelada[]>();
    for (const d of ds) {
      const valor = d.categorias[dimension];
      valores.set(valor, [...(valores.get(valor) ?? []), d]);
    }
    for (const valor of [...valores.keys()].sort()) grupos.push({ dimension, valor, ds: valores.get(valor)! });
  }
  return grupos;
}

export function puntosFuertesYDebiles(ds: DecisionRevelada[], nivel: 1 | 2): { fuerte: CategoriaVentaja | null; debil: CategoriaVentaja | null } {
  const candidatas: CategoriaVentaja[] = [];
  for (const g of porCategoria(ds)) {
    if (g.ds.length < MIN_FUERTE) continue;
    const ventaja = ventajaDe(g.ds, nivel);
    if (ventaja !== null) candidatas.push({ dimension: g.dimension, valor: g.valor, decisiones: g.ds.length, ventaja });
  }
  if (candidatas.length === 0) return { fuerte: null, debil: null };
  const fuerte = candidatas.reduce((a, b) => (b.ventaja > a.ventaja ? b : a));
  const debil = candidatas.reduce((a, b) => (b.ventaja < a.ventaja ? b : a));
  return { fuerte, debil: debil === fuerte ? null : debil };
}

export function mapaDelOjo(ds: DecisionRevelada[], nivel: 1 | 2): { global: Veredicto; celdas: CeldaMapa[] } {
  const delNivel = ds.filter((d) => d.nivel === nivel);
  const celdas = porCategoria(delNivel).map((g): CeldaMapa => {
    const faltan = Math.max(0, UMBRALES_MAPA.minDecisiones - g.ds.length);
    return { dimension: g.dimension, valor: g.valor, decisiones: g.ds.length, faltan,
             veredicto: faltan > 0 ? null : veredictoDe(g.ds, nivel, UMBRALES_MAPA) };
  });
  return { global: veredictoDe(delNivel, nivel), celdas: corregirHolm(celdas, UMBRALES_MAPA.pVerde) };
}

/**
 * Comparaciones múltiples (auditoría del 2026-11-04, §6.2): el mapa juzga unas 40 casillas a la vez y, mirando tantas,
 * alguna saldría bien por puro azar. Con Holm-Bonferroni, la casilla de p más baja necesita p < alfa/m, la siguiente
 * alfa/(m−1)… y en cuanto una no llega, ninguna de las demás es verde: así, al azar, alguna verde sale como mucho
 * `alfa` de las veces. La que era verde y no aguanta la corrección pasa a amarilla («puede ser suerte»).
 */
function corregirHolm(celdas: CeldaMapa[], alfa: number): CeldaMapa[] {
  const juzgadas = celdas.filter((c) => c.veredicto?.p != null).sort((a, b) => a.veredicto!.p! - b.veredicto!.p!);
  const aguantan = new Set<CeldaMapa>();
  for (const [k, c] of juzgadas.entries()) {
    if (c.veredicto!.p! >= alfa / (juzgadas.length - k)) break;
    aguantan.add(c);
  }
  return celdas.map((c) => (c.veredicto?.estado !== "verde" || aguantan.has(c) ? c
    : { ...c, veredicto: { ...c.veredicto, estado: semaforo(c.veredicto.ventaja!, c.veredicto.p!, 0) } }));
}

export function construirRevision(ds: DecisionRevelada[], nivel: 1 | 2, tamano: number): RevisionExamen {
  const operadas = ds.filter((d) => (nivel === 1 ? d.decision === "entraria" : d.decision === "compra" || d.decision === "venta"));
  const rs = operadas.map(rMostrada).filter((r): r is number => r !== null);
  const dudosas = nivel === 1 ? ds.filter((d) => d.decision === "dudo") : [];
  return {
    nivel, tamano, respondidas: ds.length, completa: ds.length === tamano,
    veredicto: veredictoDe(ds, nivel),
    rMedia: rs.length ? media(rs) : null,
    dudas: nivel === 1
      ? { total: dudosas.length, ganaron: dudosas.filter((d) => rEstrategia(d) > 0).length, perdieron: dudosas.filter((d) => rEstrategia(d) < 0).length }
      : null,
    ...puntosFuertesYDebiles(ds, nivel),
    setups: ds.map((d) => ({ setup: d.setup, decision: d.decision, r: rMostrada(d), acierto: aciertoDe(d) })),
  };
}

/** Porcentaje de exámenes comparables por debajo (los empates cuentan la mitad); null con menos de 50. */
export function percentil(debajo: number, iguales: number, total: number): number | null {
  if (total < MIN_COMPARABLES) return null;
  return Math.round((100 * (debajo + iguales / 2)) / total);
}
