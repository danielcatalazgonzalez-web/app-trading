import { ipDe } from "./http";

const USO_NORMAL = new Set([409, 422]);   // ya respondido y sin setups: no son intentos de ataque

/** Deja constancia de cada petición rechazada (nunca el token), para detectar ataques. */
export function registrarRechazo(request: Request, estado: number, motivo: string): void {
  if (estado < 400 || estado >= 500 || USO_NORMAL.has(estado)) return;
  console.warn(JSON.stringify({
    evento: "peticion_rechazada", estado, motivo, metodo: request.method,
    ruta: new URL(request.url).pathname.slice(0, 200), ip: ipDe(request),
  }));
}
