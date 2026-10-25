/**
 * Periodos de los rankings (spec del hito 8, §5.1), todos en UTC: la semana de lunes a domingo, el mes natural y la
 * temporada de 2 meses (T1 = enero-febrero … T6 = noviembre-diciembre). `fin` es exclusivo.
 */

export type TipoPeriodo = "semana" | "mes" | "temporada";
/** Claves: semana «2026-10-19» (su lunes), mes «2026-10» y temporada «2026-T5». */
export interface Periodo { clave: string; inicio: number; fin: number }

const DIA_MS = 86_400_000;
const FORMATOS: Record<TipoPeriodo, RegExp> = {
  semana: /^(\d{4})-(\d{2})-(\d{2})$/,
  mes: /^(\d{4})-(\d{2})$/,
  temporada: /^(\d{4})-T(\d)$/,
};

export function periodoDe(tipo: TipoPeriodo, instante: number): Periodo {
  const f = new Date(instante);
  const anio = f.getUTCFullYear(), mes = f.getUTCMonth();
  if (tipo === "semana") {
    const inicio = Date.UTC(anio, mes, f.getUTCDate()) - ((f.getUTCDay() + 6) % 7) * DIA_MS;
    return { clave: new Date(inicio).toISOString().slice(0, 10), inicio, fin: inicio + 7 * DIA_MS };
  }
  if (tipo === "mes") {
    return { clave: `${anio}-${String(mes + 1).padStart(2, "0")}`, inicio: Date.UTC(anio, mes, 1), fin: Date.UTC(anio, mes + 1, 1) };
  }
  const temporada = Math.floor(mes / 2);
  return { clave: `${anio}-T${temporada + 1}`, inicio: Date.UTC(anio, 2 * temporada, 1), fin: Date.UTC(anio, 2 * temporada + 2, 1) };
}

/** El periodo de una clave. Lanza si no es la clave de un periodo de ese tipo (un martes, el mes 13, «T7»). */
export function periodoDeClave(tipo: TipoPeriodo, clave: string): Periodo {
  const partes = FORMATOS[tipo].exec(clave);
  if (partes) {
    const [anio, n, dia] = partes.slice(1).map(Number);
    const instante = tipo === "semana" ? Date.UTC(anio, n - 1, dia) : Date.UTC(anio, tipo === "mes" ? n - 1 : (n - 1) * 2, 1);
    const periodo = periodoDe(tipo, instante);
    if (periodo.clave === clave) return periodo;
  }
  throw new Error(`«${clave}» no es la clave de un periodo de tipo ${tipo}`);
}

/** La clave del periodo anterior, también al cambiar de año. */
export function periodoAnterior(tipo: TipoPeriodo, clave: string): string {
  return periodoDe(tipo, periodoDeClave(tipo, clave).inicio - 1).clave;
}

/** La clave de la semana de una fecha «YYYY-MM-DD». */
export function semanaDeFecha(fecha: string): string {
  return periodoDe("semana", Date.parse(`${fecha}T00:00:00Z`)).clave;
}
