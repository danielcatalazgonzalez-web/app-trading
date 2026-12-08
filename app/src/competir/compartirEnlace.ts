import { T } from "../textos";

/** El móvil o la tableta: el puntero principal es táctil (como en `compartirImagen`). */
const esTactil = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** Hay botón de compartir del sistema: táctil y `navigator.share` (el mismo criterio de `compartirEnlace`). */
export const puedeCompartirConElSistema = () => esTactil() && typeof navigator.share === "function";

/**
 * Comparte el enlace de un duelo (spec del hito 9, §8): en el móvil, con el botón de compartir del sistema (WhatsApp y
 * compañía); en el ordenador, o si no hay, lo copia y lo avisa. Cerrar el diálogo no es un error.
 */
export async function compartirEnlace(url: string, texto: string, avisar: (t: string, tono?: "neutro" | "exito" | "aviso") => void):
    Promise<"compartido" | "copiado" | "cancelado"> {
  if (puedeCompartirConElSistema()) {
    try {
      await navigator.share({ title: T.marca.nombre, text: texto, url });
      return "compartido";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelado";
      // otro fallo: se copia
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    avisar(T.duelo.copiado, "exito");
    return "copiado";
  } catch {
    avisar(T.duelo.copiarFallo, "aviso");
    return "cancelado";
  }
}
