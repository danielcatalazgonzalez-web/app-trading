import type { SetupAntes } from "@app/nucleo";
import type {
  Decision, EstadoDiario, EstadoReto, ExamenActual, FilaExamen, FilaHistorialDiario, FilaHistorialReto, FinalCorto, FinalReto,
  ClasificacionSemanal, EstadoSemanal, MiFila, ModoReto, PaginaDecisiones, PerfilPublico, PeticionSesion, Privacidad, RangoYo, Ranking, RespuestaApi,
  RespuestaReto, ResultadoDiario, SesionSemanal, FilaDuelo, VistaDuelo,
  ResultadoReto, ResultadoSetup, RevisionConPosicion, SesionCreada, Suscripcion, TipoRanking, Yo,
} from "./tipos";

/** El reto libre (con su capital, estilo y activos) o el competitivo (todo igual para todos; solo la zona del dispositivo). */
export type PeticionReto = { modo?: "libre"; capital: number; estilo: "intradia" | "swing"; activos: string[] } | { modo: "torneo"; zona: string };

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
  yo(): Promise<Yo>;
  alta(turnstile: string): Promise<void>;
  crearSesion(peticion: PeticionSesion): Promise<SesionCreada>;
  antes(sesion: string, setup: string): Promise<SetupAntes>;
  responder(sesion: string, setup: string, decision: Decision): Promise<RespuestaApi>;
  confirmarEdad(): Promise<void>;
  terminarExamen(sesion: string): Promise<RevisionConPosicion>;
  revision(sesion: string): Promise<RevisionConPosicion>;
  resultado(sesion: string, setup: string): Promise<ResultadoSetup>;
  examenActual(): Promise<ExamenActual | null>;
  examenes(antes?: string): Promise<FilaExamen[]>;
  decisiones(desde: number): Promise<PaginaDecisiones>;
  preferencias(): Promise<string | null>;
  guardarPreferencias(json: string): Promise<void>;
  fusionar(paseInvitado: string): Promise<{ movidas: number }>;
  borrarCuenta(): Promise<void>;
  crearReto(p: PeticionReto): Promise<EstadoReto>;
  retoActual(modo?: ModoReto): Promise<EstadoReto | null>;
  decidirReto(sesion: string, setup: string, riesgo: number | null): Promise<RespuestaReto>;
  abandonarReto(id: string): Promise<FinalCorto>;
  finalReto(id: string): Promise<FinalReto>;
  retos(antes?: string): Promise<FilaHistorialReto[]>;
  resultadoReto(sesion: string, setup: string): Promise<ResultadoReto>;
  diario(fecha: string): Promise<EstadoDiario>;
  empezarDiario(fecha: string): Promise<{ sesion: string; setups: string[] }>;
  /** Solo confirma (como en el examen): un 409 «respondido» vale como enviado. */
  responderDiario(sesion: string, setup: string, decision: "entraria" | "no_entraria" | "dudo"): Promise<{ completado: boolean }>;
  resultadoDiario(fecha: string): Promise<ResultadoDiario>;
  diarios(antes?: string): Promise<FilaHistorialDiario[]>;
  claveAvisos(): Promise<string>;
  guardarSuscripcion(s: Suscripcion): Promise<void>;
  borrarSuscripcion(endpoint: string): Promise<void>;
  rango(): Promise<RangoYo>;
  ranking(tipo: TipoRanking, periodo: "actual" | "anterior"): Promise<Ranking>;
  /** Solo tu fila del periodo actual, sin la lista (Inicio la pide para el competitivo). */
  miFila(tipo: TipoRanking): Promise<MiFila>;
  apodoLibre(apodo: string): Promise<{ libre: boolean; motivo?: string }>;
  cambiarApodo(apodo: string): Promise<{ apodo: string; proximoCambio: string }>;
  privacidad(): Promise<Privacidad>;
  cambiarPrivacidad(p: Partial<Pick<Privacidad, "oculto" | "publica">>): Promise<Privacidad>;
  /** 404 → ErrorApi «perfil_no_disponible». */
  perfil(apodo: string): Promise<PerfilPublico>;
  /** El torneo semanal de esta semana; 503 «sin_semanal» si la reserva no llega. */
  semanal(): Promise<EstadoSemanal>;
  empezarSemanal(): Promise<SesionSemanal>;
  /** La clasificación de una semana cerrada; 404 si aún no ha cerrado. */
  clasificacionSemanal(semana: string): Promise<ClasificacionSemanal>;
  crearDuelo(): Promise<VistaDuelo>;
  /** 404 si no existe o caducó sin nadie. */
  duelo(codigo: string): Promise<VistaDuelo>;
  aceptarDuelo(codigo: string): Promise<VistaDuelo>;
  misDuelos(): Promise<{ duelos: FilaDuelo[]; balance: { ganados: number; empatados: number; perdidos: number } }>;
  revancha(codigo: string): Promise<VistaDuelo>;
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

  /**
   * Petición con pase, renovación del pase ante 401, alta ante «sin_alta» y reintentos ante fallos pasajeros. Con `creaAlgo`,
   * si se corta la conexión o no llega la respuesta a tiempo no se repite: pudo guardarse, y saldría dos veces.
   */
  async function pedir<T>(metodo: string, ruta: string, cuerpo: unknown, reintentos: number, aceptar: number[] = [], creaAlgo = false):
      Promise<{ estado: number; datos: T }> {
    let forzarPase = false;
    let altaHecha = false;
    let fallos = 0;
    for (;;) {
      let error: ErrorApi;
      try {
        const r = await unaVez(metodo, ruta, cuerpo, forzarPase);
        if (r.status === 204) return { estado: 204, datos: null as T };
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
      const pudoGuardarse = creaAlgo && (error.codigo === "red" || error.codigo === "tiempo");
      if (error.pasajero && fallos < reintentos && !pudoGuardarse) {
        await esperar(ESPERAS_GET[Math.min(fallos, ESPERAS_GET.length - 1)]);
        fallos++;
        continue;
      }
      throw error;
    }
  }

  const leer = async <T>(ruta: string) => (await pedir<T>("GET", ruta, undefined, 3)).datos;
  return {
    yo: () => leer<Yo>("/api/yo"),
    async alta(turnstile) {
      const r = await unaVez("POST", "/api/alta", { turnstile }, false);
      if (!r.ok) throw await aError(r);
    },
    crearSesion: async (peticion) => (await pedir<SesionCreada>("POST", "/api/sesiones", peticion, 1, [], true)).datos,
    antes: async (sesion, setup) =>
      (await pedir<SetupAntes>("GET", `/api/sesiones/${encodeURIComponent(sesion)}/setups/${encodeURIComponent(setup)}/antes`, undefined, 3)).datos,
    async responder(sesion, setup, decision) {
      // Sin reintentos aquí: la cola del motor decide cuándo reintentar. Un 409 trae el resultado ya guardado.
      // En un examen la respuesta es { ok: true }, y un 409 no trae nada: se da por enviada.
      const { estado, datos } = await pedir<RespuestaApi | { despues?: ResultadoSetup }>(
        "POST", "/api/respuestas", { sesion, setup, decision }, 0, [409]);
      if (estado !== 409) return datos as RespuestaApi;
      const { despues, codigo, error } = datos as { despues?: ResultadoSetup; codigo?: string; error?: string };
      if (despues) return despues;
      // Solo «ya respondido» es un éxito; con el examen ya cerrado la respuesta no cuenta y hay que saberlo.
      if (codigo === "respondido") return { ok: true };
      throw new ErrorApi(409, codigo ?? "desconocido", error ?? "Error inesperado");
    },
    confirmarEdad: async () => void (await pedir("PUT", "/api/yo", { mayorEdad: true }, 1)),
    terminarExamen: async (sesion) =>
      (await pedir<RevisionConPosicion>("POST", `/api/sesiones/${encodeURIComponent(sesion)}/terminar`, undefined, 1)).datos,
    revision: (sesion) => leer<RevisionConPosicion>(`/api/sesiones/${encodeURIComponent(sesion)}/revision`),
    resultado: (sesion, setup) => leer<ResultadoSetup>(`/api/sesiones/${encodeURIComponent(sesion)}/setups/${encodeURIComponent(setup)}/resultado`),
    examenActual: () => leer<ExamenActual | null>("/api/sesiones/actual"),
    examenes: (antes) => leer<FilaExamen[]>(antes ? `/api/examenes?antes=${encodeURIComponent(antes)}` : "/api/examenes"),
    decisiones: (desde) => leer<PaginaDecisiones>(`/api/progreso/decisiones?desde=${desde}`),
    preferencias: async () => (await leer<{ preferencias: string | null }>("/api/yo/preferencias")).preferencias,
    guardarPreferencias: async (json) => void (await pedir("PUT", "/api/yo/preferencias", { preferencias: json }, 1)),
    fusionar: async (paseInvitado) => (await pedir<{ movidas: number }>("POST", "/api/cuenta/fusionar", { paseInvitado }, 0)).datos,
    borrarCuenta: async () => void (await pedir("DELETE", "/api/cuenta", undefined, 1)),
    crearReto: async (p) => (await pedir<EstadoReto>("POST", "/api/fondeo", p, 1)).datos,
    retoActual: (modo) => leer<EstadoReto | null>(modo === "torneo" ? "/api/fondeo/actual?modo=torneo" : "/api/fondeo/actual"),
    async decidirReto(sesion, setup, riesgo) {
      // Sin reintentos: la pantalla decide. Un 409 «respondido» trae lo que se guardó la primera vez (mismo saldo).
      const cuerpo = riesgo === null ? { sesion, setup, decision: "no_entraria" } : { sesion, setup, decision: "entraria", riesgo };
      const { estado, datos } = await pedir<RespuestaReto & { codigo?: string; error?: string }>("POST", "/api/respuestas", cuerpo, 0, [409]);
      if (estado === 409 && datos.codigo !== "respondido") throw new ErrorApi(409, datos.codigo ?? "desconocido", datos.error ?? "Error inesperado");
      return datos;
    },
    abandonarReto: async (id) =>
      (await pedir<{ final: FinalCorto }>("POST", `/api/fondeo/${encodeURIComponent(id)}/abandonar`, undefined, 1)).datos.final,
    finalReto: (id) => leer<FinalReto>(`/api/fondeo/${encodeURIComponent(id)}`),
    retos: (antes) => leer<FilaHistorialReto[]>(antes ? `/api/fondeo?antes=${encodeURIComponent(antes)}` : "/api/fondeo"),
    resultadoReto: (sesion, setup) => leer<ResultadoReto>(`/api/sesiones/${encodeURIComponent(sesion)}/setups/${encodeURIComponent(setup)}/resultado`),
    diario: (fecha) => leer<EstadoDiario>(`/api/diario?fecha=${encodeURIComponent(fecha)}`),
    empezarDiario: async (fecha) => (await pedir<{ sesion: string; setups: string[] }>("POST", "/api/diario", { fecha }, 1)).datos,
    async responderDiario(sesion, setup, decision) {
      // Sin reintentos: la pantalla decide (sin conexión no se juega). Nada del resultado hasta completar.
      const { estado, datos } = await pedir<{ completado?: boolean; codigo?: string; error?: string }>(
        "POST", "/api/respuestas", { sesion, setup, decision }, 0, [409]);
      if (estado === 409 && datos.codigo !== "respondido") throw new ErrorApi(409, datos.codigo ?? "desconocido", datos.error ?? "Error inesperado");
      return { completado: estado !== 409 && datos.completado === true };
    },
    resultadoDiario: (fecha) => leer<ResultadoDiario>(`/api/diario/${encodeURIComponent(fecha)}/resultado`),
    diarios: (antes) => leer<FilaHistorialDiario[]>(antes ? `/api/diarios?antes=${encodeURIComponent(antes)}` : "/api/diarios"),
    claveAvisos: async () => (await leer<{ clave: string }>("/api/push/clave")).clave,
    guardarSuscripcion: async (s) => void (await pedir("PUT", "/api/push/suscripcion", s, 1)),
    borrarSuscripcion: async (endpoint) => void (await pedir("DELETE", "/api/push/suscripcion", { endpoint }, 1)),
    rango: () => leer<RangoYo>("/api/yo/rango"),
    ranking: (tipo, periodo) => leer<Ranking>(`/api/rankings/${tipo}?periodo=${periodo}`),
    miFila: (tipo) => leer<MiFila>(`/api/rankings/${tipo}/yo`),
    apodoLibre: (apodo) => leer<{ libre: boolean; motivo?: string }>(`/api/yo/apodo/libre?apodo=${encodeURIComponent(apodo)}`),
    cambiarApodo: async (apodo) => (await pedir<{ apodo: string; proximoCambio: string }>("PUT", "/api/yo/apodo", { apodo }, 1)).datos,
    privacidad: () => leer<Privacidad>("/api/yo/privacidad"),
    cambiarPrivacidad: async (p) => (await pedir<Privacidad>("PUT", "/api/yo/privacidad", p, 1)).datos,
    perfil: (apodo) => leer<PerfilPublico>(`/api/perfiles/${encodeURIComponent(apodo)}`),
    semanal: () => leer<EstadoSemanal>("/api/semanal"),
    empezarSemanal: async () => (await pedir<SesionSemanal>("POST", "/api/semanal", undefined, 1)).datos,
    clasificacionSemanal: (semana) => leer<ClasificacionSemanal>(`/api/semanal/${encodeURIComponent(semana)}`),
    crearDuelo: async () => (await pedir<VistaDuelo>("POST", "/api/duelos", undefined, 1, [], true)).datos,
    duelo: (codigo) => leer<VistaDuelo>(`/api/duelos/${encodeURIComponent(codigo)}`),
    aceptarDuelo: async (codigo) => (await pedir<VistaDuelo>("POST", `/api/duelos/${encodeURIComponent(codigo)}/aceptar`, undefined, 1)).datos,
    misDuelos: () => leer<{ duelos: FilaDuelo[]; balance: { ganados: number; empatados: number; perdidos: number } }>("/api/duelos"),
    revancha: async (codigo) => (await pedir<VistaDuelo>("POST", `/api/duelos/${encodeURIComponent(codigo)}/revancha`, undefined, 1, [], true)).datos,
  };
}
