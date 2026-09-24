const MENOS = "−";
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

export const formatearDistancia = (valor: number, unidad: string, decimales: number) => `${formatearNumero(valor, decimales)} ${unidad}`;
export const formatearR = (r: number) => `${formatearNumero(r, 2)} R`;

export function formatearMinutos(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) {
    const h = Math.floor(minutos / 60);
    const m = minutos % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.floor(minutos / 1440);
  const h = Math.floor((minutos % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}
