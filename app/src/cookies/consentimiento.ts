/**
 * La elección de cookies (spec del hito 11, §6.1): en `localStorage`, con la decisión, la fecha y la versión (la lista
 * de píxeles). Se vuelve a preguntar si cambia la versión o si pasan 12 meses. Si el navegador no deja guardar, no se
 * sabe nada: se pregunta en cada visita y, mientras tanto, cuenta como rechazo.
 */
export type Decision = "aceptar" | "rechazar";

const CLAVE = "consentimiento-cookies";
export const CADUCIDAD_DIAS = 365;

export function leerDecision(version: string, ahora: number): Decision | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { decision?: unknown; fecha?: unknown; version?: unknown } | null;
    if (!v || (v.decision !== "aceptar" && v.decision !== "rechazar") || v.version !== version || typeof v.fecha !== "string") return null;
    const fecha = Date.parse(v.fecha);
    if (!Number.isFinite(fecha) || ahora - fecha > CADUCIDAD_DIAS * 86_400_000) return null;
    return v.decision;
  } catch {
    return null;
  }
}

export function guardarDecision(decision: Decision, version: string, ahora: number): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ decision, fecha: new Date(ahora).toISOString(), version }));
  } catch {
    // sin almacenamiento: vale solo para esta visita
  }
}
