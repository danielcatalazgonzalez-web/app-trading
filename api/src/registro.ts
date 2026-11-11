import { type CodigoError, ipDe } from "./http";

const USO_NORMAL = new Set([409, 422]);   // ya respondido y sin setups: no son intentos de ataque
/**
 * También uso normal, sin IP en el registro (auditoría del 2026-11-04, §3.1.2): la primera petición de cada persona nueva
 * (403 «sin_alta», justo antes de darse de alta), las reglas del juego (solo registrados, sin apodo, el tope del
 * invitado, las descargas por delante, oculto, la revancha de otro, un perfil que no está disponible, un reto diario
 * fuera de fecha) y un pase caducado, que la app renueva sola. Los 404 de una regla del juego llegan con `usoNormal`.
 */
const CODIGOS_DE_USO_NORMAL = new Set<CodigoError>([
  "sin_alta", "solo_registrados", "limite_invitado", "limite_descargas", "espera_anterior", "sin_apodo", "oculto", "no_es_para_ti", "token_caducado",
  "perfil_no_disponible", "fecha_fuera",
]);

/** Deja constancia de cada petición rechazada que puede ser un ataque (nunca el token), para detectarlos. */
export function registrarRechazo(request: Request, estado: number, motivo: string, codigo?: CodigoError, usoNormal = false): void {
  if (usoNormal || estado < 400 || estado >= 500 || USO_NORMAL.has(estado) || (codigo !== undefined && CODIGOS_DE_USO_NORMAL.has(codigo))) return;
  console.warn(JSON.stringify({
    evento: "peticion_rechazada", estado, motivo, metodo: request.method,
    ruta: new URL(request.url).pathname.slice(0, 200), ip: ipDe(request),
  }));
}
