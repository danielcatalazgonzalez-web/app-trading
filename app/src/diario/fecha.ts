import { fechaLocal } from "@app/nucleo";

/** La zona horaria del dispositivo (IANA); UTC si el navegador no la da. */
export function zonaDispositivo(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** La fecha de hoy en el dispositivo: cada uno juega el reto de su fecha local (spec del hito 6, §4). */
export function hoyLocal(): string {
  return fechaLocal(zonaDispositivo(), Date.now());
}
