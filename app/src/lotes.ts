/**
 * Valor de un lote estándar de cada activo, para enseñar el stop, el objetivo y el resultado en euros (petición del
 * autor, 2026-10-13). Divisas: 100.000 unidades de la base; metales, petróleo y cripto, sus tamaños habituales;
 * índices, el multiplicador de su contrato de futuros estándar.
 */
type Divisa = "EUR" | "USD" | "JPY" | "GBP" | "CHF" | "AUD" | "CAD" | "NZD";

/** Euros por unidad de cada divisa: cambios aproximados y fijos (la app oculta la fecha real de cada setup). */
const EUROS: Record<Divisa, number> = { EUR: 1, USD: 0.86, JPY: 0.0058, GBP: 1.15, CHF: 1.07, AUD: 0.56, CAD: 0.62, NZD: 0.51 };

interface Lote {
  porUnidad: number;     // lo que vale con 1 lote moverse 1 unidad del setup (1 pip, 1 punto o 1 $), en `divisa`
  divisa: Divisa;
  descripcion: string;   // qué es 1 lote: «100.000 EUR», «100 onzas», «25 € por punto»
  nocional: [number, Divisa];   // lo que mueve 1 lote, para el margen: en divisas, 100.000 de la base; en lo demás, al precio de referencia
  apalancamiento: number;       // el típico de una cuenta de fondeo
}

/** Par de divisas: 1 lote son 100.000 de la base; 1 pip vale 10 de la cotizada (1.000 en los pares con yen). */
function par(id: string): Lote {
  const base = id.slice(0, 3).toUpperCase() as Divisa;
  const cotizada = id.slice(3).toUpperCase() as Divisa;
  return { porUnidad: cotizada === "JPY" ? 1000 : 10, divisa: cotizada, descripcion: `100.000 ${base}`, nocional: [100_000, base], apalancamiento: 100 };
}

/**
 * Un activo que no es una divisa. `precio`: uno de referencia, fijo y aproximado (la app no sabe el real), solo para el
 * margen del reto.
 */
function otro(porUnidad: number, divisa: Divisa, descripcion: string, precio: number, apalancamiento: number): Lote {
  return { porUnidad, divisa, descripcion, nocional: [porUnidad * precio, divisa], apalancamiento };
}

const PARES = ["eurusd", "gbpusd", "usdjpy", "usdchf", "audusd", "usdcad", "nzdusd", "eurgbp", "eurjpy", "gbpjpy", "eurchf", "audjpy"];

const LOTES: Record<string, Lote> = {
  ...Object.fromEntries(PARES.map((id) => [id, par(id)])),
  // apalancamiento de fondeo: 1:100 divisas, 1:50 metales, 1:20 índices, 1:10 petróleo, 1:2 cripto
  xauusd: otro(100, "USD", "100 onzas", 2000, 50),
  xagusd: otro(5000, "USD", "5.000 onzas", 25, 50),
  brentusd: otro(1000, "USD", "1.000 barriles", 80, 10),
  spx500: otro(50, "USD", "50 $ por punto", 4500, 20),
  nas100: otro(20, "USD", "20 $ por punto", 15_000, 20),
  ger40: otro(25, "EUR", "25 € por punto", 16_000, 20),
  uk100: otro(10, "GBP", "10 £ por punto", 7500, 20),
  jp225: otro(1000, "JPY", "1.000 ¥ por punto", 33_000, 20),
  btcusd: otro(1, "USD", "1 BTC", 40_000, 2),
  ethusd: otro(1, "USD", "1 ETH", 2500, 2),
};

/** Euros que vale una distancia del setup (en su unidad) con 1 lote; null si el activo no tiene lote conocido. */
export function eurosDeDistancia(activo: string, distancia: number): number | null {
  const lote = LOTES[activo];
  return lote ? distancia * lote.porUnidad * EUROS[lote.divisa] : null;
}

/** «1 lote = 100.000 EUR · cambio aproximado» (sin el cambio si ya cotiza en euros); null si no se conoce. */
export function textoLote(activo: string): string | null {
  const lote = LOTES[activo];
  if (!lote) return null;
  return `1 lote = ${lote.descripcion}${lote.divisa === "EUR" ? "" : " · cambio aproximado"}`;
}

/**
 * Spread típico de cada activo, en la unidad del setup (pips, $ o puntos): el que la fábrica resta de cada resultado,
 * copiado de `fabrica/src/fabrica/config.py` (si cambia allí, cambiarlo aquí). Sin Bitcoin ni Ethereum: el suyo es un %
 * del precio, y la app no ve el precio.
 */
const SPREADS: Record<string, number> = {
  eurusd: 1.0, gbpusd: 1.4, usdjpy: 1.2, usdchf: 1.5, audusd: 1.2, usdcad: 1.6, nzdusd: 1.8,
  eurgbp: 1.5, eurjpy: 1.8, gbpjpy: 2.5, eurchf: 2.0, audjpy: 2.0,
  xauusd: 0.30, xagusd: 0.03, brentusd: 0.04, spx500: 0.5, nas100: 1.5, ger40: 1.5, uk100: 1.5, jp225: 10.0,
};

/** El spread típico de un activo, en la unidad del setup; null si no se conoce (cripto o un activo nuevo). */
export function spreadTipico(activo: string): number | null {
  return SPREADS[activo] ?? null;
}

const dolares = (divisa: Divisa) => EUROS[divisa] / EUROS.USD;

/**
 * Para el reto de fondeo (en dólares): con `enJuego` $ arriesgados y el stop a `distancia` (en la unidad del setup), los
 * lotes de la operación (exactos) y el margen que retendría el bróker (aproximado: precio de referencia y apalancamiento
 * típico de fondeo); null si el activo no tiene lote conocido.
 */
export function posicionReto(activo: string, distancia: number, enJuego: number): { lotes: number; margen: number } | null {
  const lote = LOTES[activo];
  const porLote = lote ? distancia * lote.porUnidad * dolares(lote.divisa) : 0;
  if (!lote || !(porLote > 0)) return null;
  const lotes = enJuego / porLote;
  const [cantidad, divisa] = lote.nocional;
  return { lotes, margen: (lotes * cantidad * dolares(divisa)) / lote.apalancamiento };
}
