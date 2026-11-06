const MENOS = "−";
/** Entre la cifra y su unidad («−0,58 %», «43 min»): un espacio que no se parte, para que nunca queden en líneas distintas. */
export const UNIDAD = "\u00a0";
const formateadores = new Map<number, Intl.NumberFormat>();

function formateador(decimales: number): Intl.NumberFormat {
  let f = formateadores.get(decimales);
  if (!f) {
    f = new Intl.NumberFormat("es-ES", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    formateadores.set(decimales, f);
  }
  return f;
}

/** Coma decimal, signo menos tipográfico y «+» en los positivos (si se pide). Lo que redondea a 0 va sin signo. */
export function formatearNumero(valor: number, decimales: number, conSigno = true): string {
  const redondeado = Number(valor.toFixed(decimales));
  const texto = formateador(decimales).format(Math.abs(redondeado));
  if (redondeado === 0) return texto;
  return (redondeado < 0 ? MENOS : conSigno ? "+" : "") + texto;
}

export const formatearDistancia = (valor: number, unidad: string, decimales: number) => `${formatearNumero(valor, decimales)}${UNIDAD}${unidad}`;
export const formatearR = (r: number) => `${formatearNumero(r, 2)}${UNIDAD}R`;

const conMiles = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });

/** Un entero con punto de miles siempre (también en las de 4 cifras: «1.085»), signo menos tipográfico y «+» si se pide. */
export function formatearEntero(valor: number, conSigno = true): string {
  const redondeado = Math.round(valor);
  const signo = redondeado < 0 ? MENOS : conSigno && redondeado > 0 ? "+" : "";
  return `${signo}${conMiles.format(Math.abs(redondeado))}`;
}

export type Moneda = "€" | "$";

/**
 * Dinero entero con signo y punto de miles («+105 €», «−1.393 $»); por debajo de 10, con céntimos («+8,60 €»). En
 * euros, lo de 1 lote del ejercicio; en dólares, el saldo del reto de fondeo.
 */
export function formatearDinero(valor: number, moneda: Moneda, conSigno = true): string {
  if (Math.abs(valor) < 10) return `${formatearNumero(valor, 2, conSigno)}${UNIDAD}${moneda}`;
  return `${formatearEntero(valor, conSigno)}${UNIDAD}${moneda}`;
}

export const formatearEuros = (euros: number, conSigno = true) => formatearDinero(euros, "€", conSigno);

/** Un resultado en euros con su R entre paréntesis («+423 € (+1,17 R)»), o solo la R si no hay euros. */
export const formatearImporte = (r: number, eurosPorR: number | null) =>
  eurosPorR === null ? formatearR(r) : `${formatearEuros(r * eurosPorR)} (${formatearR(r)})`;

export function formatearMinutos(minutos: number): string {
  if (minutos < 60) return `${minutos}${UNIDAD}min`;
  if (minutos < 1440) {
    const h = Math.floor(minutos / 60);
    const m = minutos % 60;
    return m ? `${h}${UNIDAD}h ${m}${UNIDAD}min` : `${h}${UNIDAD}h`;
  }
  const d = Math.floor(minutos / 1440);
  const h = Math.floor((minutos % 1440) / 60);
  return h ? `${d}${UNIDAD}d ${h}${UNIDAD}h` : `${d}${UNIDAD}d`;
}
