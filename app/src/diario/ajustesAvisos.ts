import { HORA_AVISO_DEFECTO } from "@app/nucleo";

/**
 * Lo elegido para los avisos en este dispositivo (no viaja con la cuenta: cada dispositivo tiene su suscripción): si
 * los quiere, la hora, el recordatorio y la zona con la que se guardó la suscripción (para notar un viaje).
 */
export interface AjustesAvisos { activos: boolean; horaAviso: string; recordatorio: boolean; zona: string | null }

const CLAVE = "avisos-diario";
const INICIALES: AjustesAvisos = { activos: false, horaAviso: HORA_AVISO_DEFECTO, recordatorio: true, zona: null };
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function leerAjustesAvisos(): AjustesAvisos {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as Partial<AjustesAvisos>;
    return {
      activos: g.activos === true,
      horaAviso: typeof g.horaAviso === "string" && HORA.test(g.horaAviso) ? g.horaAviso : INICIALES.horaAviso,
      recordatorio: g.recordatorio !== false,
      zona: typeof g.zona === "string" ? g.zona : null,
    };
  } catch {
    return INICIALES;   // JSON roto o almacenamiento bloqueado
  }
}

export function guardarAjustesAvisos(a: AjustesAvisos): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(a));
  } catch {
    // almacenamiento bloqueado: se recuerda solo mientras esté abierta
  }
}
