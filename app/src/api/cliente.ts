import type { SetupAntes } from "@app/nucleo";
import type { Decision, PeticionSesion, ResultadoSetup, SesionCreada } from "./tipos";

/** Error de la API (o de la red) con el código estable que devuelve el servidor. */
export class ErrorApi extends Error {
  readonly estado: number;
  readonly codigo: string;
  readonly reintentarEn: number | null;   // segundos (cabecera Retry-After)
  constructor(estado: number, codigo: string, mensaje: string, reintentarEn: number | null = null) {
    super(mensaje);
    this.name = "ErrorApi";
    this.estado = estado;
    this.codigo = codigo;
    this.reintentarEn = reintentarEn;
  }
  /** Sin conexión, sin respuesta o servidor caído: tiene sentido reintentar más tarde. */
  get pasajero(): boolean {
    return this.codigo === "red" || this.codigo === "tiempo" || this.estado >= 500;
  }
}

export interface Cliente {
  yo(): Promise<{ id: string; anonimo: boolean }>;
  alta(turnstile: string): Promise<void>;
  crearSesion(peticion: PeticionSesion): Promise<SesionCreada>;
  antes(sesion: string, setup: string): Promise<SetupAntes>;
  responder(sesion: string, setup: string, decision: Decision): Promise<ResultadoSetup>;
}

export interface OpcionesCliente {
  pase(forzar: boolean): Promise<string>;
  darDeAlta(): Promise<void>;              // se llama ante un 403 «sin_alta»
  fetch?: typeof fetch;
  esperar?(ms: number): Promise<void>;
  tiempoMaximo?: number;                   // ms por petición (10.000)
}

export const ESPERAS_GET = [1000, 2000, 4000];

export function crearCliente(opciones: OpcionesCliente): Cliente {
  const hacerFetch = opciones.fetch ?? ((url: RequestInfo | URL, init?: RequestInit) => fetch(url, init));
  const esperar = opciones.esperar ?? ((ms: number) => new Promise<void>((listo) => setTimeout(listo, ms)));
  const tiempoMaximo = opciones.tiempoMaximo ?? 10_000;

  async function unaVez(metodo: string, ruta: string, cuerpo: unknown, forzarPase: boolean): Promise<Response> {
    const cabeceras: Record<string, string> = { Authorization: `Bearer ${await opciones.pase(forzarPase)}` };
    if (cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), tiempoMaximo);
    try {
      return await hacerFetch(ruta, {
        method: metodo, headers: cabeceras, signal: control.signal,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      });
    } catch {
      if (control.signal.aborted) throw new ErrorApi(0, "tiempo", "El servidor tarda demasiado en responder");
      throw new ErrorApi(0, "red", "No hay conexión con el servidor");
    } finally {
      clearTimeout(reloj);
    }
  }

  async function aError(r: Response): Promise<ErrorApi> {
    let datos: { error?: unknown; codigo?: unknown } = {};
    try {
      datos = await r.json();
    } catch {
      // sin cuerpo JSON
    }
    const espera = Number(r.headers.get("Retry-After"));
    return new ErrorApi(
      r.status,
      typeof datos.codigo === "string" ? datos.codigo : r.status >= 500 ? "interno" : "desconocido",
      typeof datos.error === "string" ? datos.error : "Error inesperado",
      Number.isFinite(espera) && espera > 0 ? espera : null,
    );
  }

  /** Petición con pase, renovación del pase ante 401, alta ante «sin_alta» y reintentos ante fallos pasajeros. */
  async function pedir<T>(metodo: string, ruta: string, cuerpo: unknown, reintentos: number, aceptar: number[] = []):
      Promise<{ estado: number; datos: T }> {
    let forzarPase = false;
    let altaHecha = false;
    let fallos = 0;
    for (;;) {
      let error: ErrorApi;
      try {
        const r = await unaVez(metodo, ruta, cuerpo, forzarPase);
        if (r.ok || aceptar.includes(r.status)) return { estado: r.status, datos: (await r.json()) as T };
        error = await aError(r);
        if (r.status === 401 && !forzarPase) {
          forzarPase = true;
          continue;
        }
        if (error.codigo === "sin_alta" && !altaHecha) {
          altaHecha = true;
          await opciones.darDeAlta();
          continue;
        }
      } catch (e) {
        if (!(e instanceof ErrorApi)) throw e;
        error = e;
      }
      if (error.pasajero && fallos < reintentos) {
        await esperar(ESPERAS_GET[Math.min(fallos, ESPERAS_GET.length - 1)]);
        fallos++;
        continue;
      }
      throw error;
    }
  }

  return {
    yo: async () => (await pedir<{ id: string; anonimo: boolean }>("GET", "/api/yo", undefined, 3)).datos,
    async alta(turnstile) {
      const r = await unaVez("POST", "/api/alta", { turnstile }, false);
      if (!r.ok) throw await aError(r);
    },
    crearSesion: async (peticion) => (await pedir<SesionCreada>("POST", "/api/sesiones", peticion, 1)).datos,
    antes: async (sesion, setup) =>
      (await pedir<SetupAntes>("GET", `/api/sesiones/${sesion}/setups/${setup}/antes`, undefined, 3)).datos,
    async responder(sesion, setup, decision) {
      // Sin reintentos aquí: la cola del motor decide cuándo reintentar. Un 409 trae el resultado ya guardado.
      const { estado, datos } = await pedir<ResultadoSetup | { despues: ResultadoSetup }>(
        "POST", "/api/respuestas", { sesion, setup, decision }, 0, [409]);
      return estado === 409 ? (datos as { despues: ResultadoSetup }).despues : (datos as ResultadoSetup);
    },
  };
}
