/** Utilidades HTTP comunes: errores, JSON, CORS y validación de ids. */
export const ID_SETUP = /^[a-z2-9]{12}$/;
export const ID_SESION = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const MAX_CUERPO = 10_000;   // bytes

export type CodigoError =
  | "peticion" | "token" | "sin_alta" | "turnstile" | "limite_descargas" | "espera_anterior" | "no_encontrado" | "respondido"
  | "sin_setups" | "limite_ritmo" | "limite_sesiones" | "limite_minuto" | "limite_dia" | "interno" | "acceso_caido"
  | "solo_registrados" | "identificacion_caducada" | "limite_invitado" | "examen_abierto" | "examen_cerrado" | "pase_invitado"
  | "apodo_formato" | "apodo_no_permitido" | "apodo_cogido" | "apodo_plazo" | "perfil_no_disponible"
  | "reto_abierto" | "sin_meses" | "fuera_de_turno" | "reto_cerrado" | "fecha_fuera" | "fecha_pasada" | "sin_reto" | "sin_avisos"
  | "ya_inscrito" | "zona" | "temporada_cerrada" | "semanal_cerrado" | "sin_semanal" | "sin_apodo" | "oculto"
  | "demasiados_duelos" | "propio" | "duelo_ocupado" | "duelo_cerrado" | "no_es_para_ti" | "reservado" | "token_caducado";

/** Error que se devuelve al cliente: estado HTTP, código estable (la app decide con él) y mensaje en español. */
export class ErrorHttp extends Error {
  estado: number;
  codigo: CodigoError;
  cabeceras: Record<string, string>;
  extra: Record<string, unknown>;   // datos que acompañan al error (p. ej. «disponibles» en sin_setups)
  usoNormal = false;                // una regla del juego, no un posible ataque: el registro no apunta la IP
  constructor(estado: number, codigo: CodigoError, mensaje: string, cabeceras: Record<string, string> = {},
              extra: Record<string, unknown> = {}) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
    this.cabeceras = cabeceras;
    this.extra = extra;
  }
}

export function json(datos: unknown, estado = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cabeceras },
  });
}

export async function leerJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_CUERPO) throw new ErrorHttp(413, "peticion", "Petición demasiado grande");
  const bytes = await leerHasta(request, MAX_CUERPO);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ErrorHttp(400, "peticion", "Petición no válida");
  }
}

/** Lee el cuerpo sin pasar de «maximo» bytes: si los supera, deja de leer y da 413 (nunca se carga entero). */
async function leerHasta(request: Request, maximo: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximo) {
      await lector.cancel();
      throw new ErrorHttp(413, "peticion", "Petición demasiado grande");
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let posicion = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, posicion);
    posicion += trozo.byteLength;
  }
  return bytes;
}

export function cabecerasCors(request: Request, origenPermitido: string): Record<string, string> {
  const origen = request.headers.get("Origin");
  if (origen !== origenPermitido) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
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
/**
 * Un «no encontrado» que es una regla del juego (un setup reservado en otra partida, un resultado aún oculto): para la
 * app, igual que cualquier 404; el registro no apunta la IP (auditoría del 2026-11-04, §3.1.2; revisión final).
 */
export function noEncontradoPorRegla(): ErrorHttp {
  const e = new ErrorHttp(404, "no_encontrado", "No encontrado");
  e.usoNormal = true;
  return e;
}

export function ipDe(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "desconocida";
}
