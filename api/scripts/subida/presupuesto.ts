/**
 * El presupuesto de escrituras de D1 para subir el catálogo en el plan gratuito (plan del hito 3b, T3): 100.000 filas
 * escritas al día, contadas por Cloudflare en UTC; al pasarse, las consultas fallan hasta las 00:00 UTC.
 */
import type { ApunteSubida } from "./subir-catalogo";

/**
 * Un setup nuevo escribe su fila, la entrada de su clave primaria (`id TEXT PRIMARY KEY` en una tabla con rowid lleva
 * su propio índice) y una en cada uno de sus 3 índices: 5 (revisión final; medido en el simulador, api/test/subida.test.ts).
 */
export const ESCRITURAS_POR_SETUP = 5;
/** Lo que se gasta al día como mucho: deja margen para las migraciones y para lo que escriba la propia app. */
export const PRESUPUESTO_DIARIO = 90_000;
/** Lo más que se deja pedir con --presupuesto: el día tiene 100.000. */
export const PRESUPUESTO_MAXIMO = 95_000;
/** Lo libre que pide la reserva del reto diario y del torneo (marca ~4.840 setups y sus índices) para hacerse en un día. */
export const LIBRE_PARA_RESERVA = 60_000;
/** Sentencias por debajo de los 100 KB que admite D1 remota. */
export const BYTES_POR_SENTENCIA = 90_000;
/** El día nuevo empieza 10 minutos después de las 00:00 UTC: si el reloj del ordenador va adelantado, no se gasta el de Cloudflare. */
const MARGEN_DIA_MS = 10 * 60_000;

export const diaUtc = (d: Date): string => d.toISOString().slice(0, 10);

/** El apunte con el contador del día de hoy (en UTC, con el margen): si ha cambiado el día, vuelve a cero. */
export function alDia(apunte: ApunteSubida, ahora: Date): ApunteSubida {
  const dia = diaUtc(new Date(ahora.getTime() - MARGEN_DIA_MS));
  return apunte.dia === dia ? apunte : { ...apunte, dia, escritas: 0 };
}

export const cabe = (apunte: ApunteSubida, coste: number, presupuesto: number): boolean => apunte.escritas + coste <= presupuesto;

/** El presupuesto de `--presupuesto`: un entero de 1 a 95.000 (con «50.000» o «150000» se niega en vez de adivinar). */
export function leerPresupuesto(texto: string | undefined): number {
  if (texto === undefined) return PRESUPUESTO_DIARIO;
  const n = Number(texto);
  if (!/^\d+$/.test(texto) || !Number.isInteger(n) || n < 1 || n > PRESUPUESTO_MAXIMO) {
    throw new Error(`--presupuesto tiene que ser un número entero de 1 a ${PRESUPUESTO_MAXIMO}, sin puntos (ha llegado «${texto}»)`);
  }
  return n;
}

/** Cuándo vuelve a haber presupuesto (las 00:10 UTC siguientes), en hora de España. */
export function cuandoSeguir(ahora: Date): string {
  const desde = new Date(ahora.getTime() - MARGEN_DIA_MS);
  const manana = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate() + 1) + MARGEN_DIA_MS);
  const partes = Object.fromEntries(new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid", hour: "numeric", minute: "numeric", day: "numeric", month: "numeric", hourCycle: "h23",
  }).formatToParts(manana).map((p) => [p.type, p.value.padStart(2, "0")]));   // workerd y Node no rellenan igual
  return `a partir de las ${partes.hour}:${partes.minute} del ${partes.day}/${partes.month} (hora de España)`;
}
