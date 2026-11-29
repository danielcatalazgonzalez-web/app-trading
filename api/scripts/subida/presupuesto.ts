/**
 * El presupuesto de escrituras de D1 para subir el catálogo en el plan gratuito (plan del hito 3b, T3): 100.000 filas
 * escritas al día, contadas por Cloudflare en UTC; al pasarse, las consultas fallan hasta las 00:00 UTC.
 */
import type { ApunteSubida } from "./subir-catalogo";

/** Un setup nuevo escribe su fila y una entrada en cada uno de sus 3 índices (migraciones de `setups`). */
export const ESCRITURAS_POR_SETUP = 4;
/** Lo que se gasta al día como mucho: deja margen para las migraciones y para lo que escriba la propia app. */
export const PRESUPUESTO_DIARIO = 90_000;
/** Lo libre que pide la reserva del reto diario y del torneo (marca ~4.840 setups y sus índices) para hacerse en un día. */
export const LIBRE_PARA_RESERVA = 60_000;
/** Sentencias por debajo de los 100 KB que admite D1 remota. */
export const BYTES_POR_SENTENCIA = 90_000;

export const diaUtc = (d: Date): string => d.toISOString().slice(0, 10);

/** El apunte con el contador del día de hoy (en UTC): si ha cambiado el día, vuelve a cero. */
export function alDia(apunte: ApunteSubida, ahora: Date): ApunteSubida {
  const dia = diaUtc(ahora);
  return apunte.dia === dia ? apunte : { ...apunte, dia, escritas: 0 };
}

export const cabe = (apunte: ApunteSubida, coste: number, presupuesto: number): boolean => apunte.escritas + coste <= presupuesto;

/** Cuándo vuelve a haber presupuesto (las 00:00 UTC siguientes), en hora de España. */
export function cuandoSeguir(ahora: Date): string {
  const manana = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() + 1));
  const partes = Object.fromEntries(new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid", hour: "numeric", minute: "numeric", day: "numeric", month: "numeric", hourCycle: "h23",
  }).formatToParts(manana).map((p) => [p.type, p.value.padStart(2, "0")]));   // workerd y Node no rellenan igual
  return `a partir de las ${partes.hour}:${partes.minute} del ${partes.day}/${partes.month} (hora de España)`;
}
