/** Cómo consigue la app su pase: Firebase en producción; el «Google de mentira» en modo simulado. */
export interface Acceso {
  iniciar(): Promise<void>;
  pase(forzar: boolean): Promise<string>;
  /** Token de Turnstile para el alta; `contenedor` es donde se dibuja la casilla si Cloudflare la pide. */
  tokenTurnstile(contenedor: HTMLElement): Promise<string>;
  /** Lo que sabe el acceso de la cuenta (el servidor no guarda email ni nombre). */
  datos(): DatosAcceso;
  /** Vincula Google a la cuenta anónima o, si ya tenía cuenta, entra en ella (hay que fusionar). */
  registrarConGoogle(): Promise<ResultadoRegistro>;
  /** Firebase manda un correo (null); el acceso local lo completa al instante. */
  enviarEnlaceEmail(email: string): Promise<ResultadoRegistro | null>;
  completarEnlaceEmail(url: string, email: string | null): Promise<ResultadoRegistro>;
  cerrarSesion(): Promise<void>;
  /** Borra la cuenta de acceso (los datos del servidor se borran antes, con la API). */
  borrarAcceso(): Promise<void>;
}

export interface DatosAcceso {
  anonimo: boolean;
  email: string | null;
  nombre: string | null;
}

/** «existente»: esa cuenta ya existía y ahora se está en ella; el pase del invitado sirve para fusionar lo jugado. */
export type ResultadoRegistro = { tipo: "vinculada" } | { tipo: "existente"; paseInvitado: string };

/** Firebase exige haber entrado hace poco para borrar la cuenta, y no se puede repetir aquí (cuenta con email). */
export class ErrorAccesoReciente extends Error {
  constructor() {
    super("Hace falta volver a entrar");
    this.name = "ErrorAccesoReciente";
  }
}

/** El usuario cerró la ventana de Google o canceló: no es un error que haya que enseñar. */
export class ErrorCancelado extends Error {
  constructor() {
    super("Registro cancelado");
    this.name = "ErrorCancelado";
  }
}

export async function crearAcceso(): Promise<Acceso> {
  // Vite sustituye la constante al compilar: la rama que no toca desaparece del paquete (y su import con ella).
  if (import.meta.env.VITE_ACCESO === "local") {
    const { crearAccesoLocal } = await import("./local");
    return crearAccesoLocal();
  }
  const { crearAccesoFirebase } = await import("./firebase");
  return crearAccesoFirebase();
}

let compartido: Promise<Acceso> | null = null;

/** Un único acceso por visita (evita crear dos cuentas anónimas a la vez). */
export function obtenerAccesoCompartido(): Promise<Acceso> {
  compartido ??= crearAcceso()
    .then(async (acceso) => {
      await acceso.iniciar();
      return acceso;
    })
    .catch((error) => {
      compartido = null;
      throw error;
    });
  return compartido;
}
