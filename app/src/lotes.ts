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
}

/** Par de divisas: 1 lote son 100.000 de la base; 1 pip vale 10 de la cotizada (1.000 en los pares con yen). */
function par(id: string): Lote {
  const cotizada = id.slice(3).toUpperCase() as Divisa;
  return { porUnidad: cotizada === "JPY" ? 1000 : 10, divisa: cotizada, descripcion: `100.000 ${id.slice(0, 3).toUpperCase()}` };
}

const PARES = ["eurusd", "gbpusd", "usdjpy", "usdchf", "audusd", "usdcad", "nzdusd", "eurgbp", "eurjpy", "gbpjpy", "eurchf", "audjpy"];

const LOTES: Record<string, Lote> = {
  ...Object.fromEntries(PARES.map((id) => [id, par(id)])),
  xauusd: { porUnidad: 100, divisa: "USD", descripcion: "100 onzas" },
  xagusd: { porUnidad: 5000, divisa: "USD", descripcion: "5.000 onzas" },
  brentusd: { porUnidad: 1000, divisa: "USD", descripcion: "1.000 barriles" },
  spx500: { porUnidad: 50, divisa: "USD", descripcion: "50 $ por punto" },
  nas100: { porUnidad: 20, divisa: "USD", descripcion: "20 $ por punto" },
  ger40: { porUnidad: 25, divisa: "EUR", descripcion: "25 € por punto" },
  uk100: { porUnidad: 10, divisa: "GBP", descripcion: "10 £ por punto" },
  jp225: { porUnidad: 1000, divisa: "JPY", descripcion: "1.000 ¥ por punto" },
  btcusd: { porUnidad: 1, divisa: "USD", descripcion: "1 BTC" },
  ethusd: { porUnidad: 1, divisa: "USD", descripcion: "1 ETH" },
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
