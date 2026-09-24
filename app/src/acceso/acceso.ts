/** Cómo consigue la app su pase: Firebase en producción; el «Google de mentira» en modo simulado. */
export interface Acceso {
  iniciar(): Promise<void>;
  pase(forzar: boolean): Promise<string>;
  /** Token de Turnstile para el alta; `contenedor` es donde se dibuja la casilla si Cloudflare la pide. */
  tokenTurnstile(contenedor: HTMLElement): Promise<string>;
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
