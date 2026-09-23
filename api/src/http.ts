/** Utilidades HTTP comunes: errores, JSON, CORS y validación de ids. */
export const ID_SETUP = /^[a-z2-9]{12}$/;
export const ID_SESION = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const MAX_CUERPO = 10_000;   // bytes

export class ErrorHttp extends Error {
  estado: number;
  cabeceras: Record<string, string>;
  constructor(estado: number, mensaje: string, cabeceras: Record<string, string> = {}) {
    super(mensaje);
    this.estado = estado;
    this.cabeceras = cabeceras;
  }
}

export function json(datos: unknown, estado = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cabeceras },
  });
}

export async function leerJson(request: Request): Promise<unknown> {
  const texto = await request.text();
  if (texto.length > MAX_CUERPO) throw new ErrorHttp(413, "Petición demasiado grande");
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorHttp(400, "Petición no válida");
  }
}

export function cabecerasCors(request: Request, origenPermitido: string): Record<string, string> {
  const origen = request.headers.get("Origin");
  if (origen !== origenPermitido) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function conCabeceras(respuesta: Response, cabeceras: Record<string, string>): Response {
  const nueva = new Response(respuesta.body, respuesta);
  const todas = { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", ...cabeceras };
  for (const [clave, valor] of Object.entries(todas)) nueva.headers.set(clave, valor);
  return nueva;
}

/** IP de quien llama; Cloudflare la pone en esta cabecera. */
export function ipDe(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "desconocida";
}
