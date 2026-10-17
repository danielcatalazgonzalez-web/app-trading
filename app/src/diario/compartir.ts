import type { ResultadoDiario } from "../api/tipos";
import { dibujarTarjeta } from "./imagenTarjeta";

type Dibujar = (r: ResultadoDiario, enlace: string) => Promise<Blob>;

/**
 * Comparte el resultado (spec del hito 6, §9): con Web Share y ficheros, el texto de la tarjeta («¿Tú entrarías? ·
 * Reto #123 🟩🟥🟩⬜🟩 +2,4 R» y el enlace) y la imagen; si no se puede, copia el texto («fallo» si tampoco hay
 * portapapeles). Cancelar el diálogo no copia nada.
 */
export async function compartir(r: ResultadoDiario, enlace: string, dibujar: Dibujar = dibujarTarjeta): Promise<"compartido" | "copiado" | "cancelado" | "fallo"> {
  if (typeof navigator.canShare === "function" && typeof navigator.share === "function") {
    try {
      const imagen = new File([await dibujar(r, enlace)], `reto-${r.numero}.png`, { type: "image/png" });
      const datos: ShareData = { text: r.texto, files: [imagen] };
      if (navigator.canShare(datos)) {
        await navigator.share(datos);
        return "compartido";
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelado";
      // otro fallo (p. ej. sin permiso para compartir ficheros): se copia el texto
    }
  }
  // sin https (p. ej. el móvil contra la API local por la red) no hay portapapeles: «fallo», y la pantalla lo dice
  try {
    await navigator.clipboard.writeText(r.texto);
    return "copiado";
  } catch {
    return "fallo";
  }
}

/** «Descargar imagen»: el PNG de 1080 × 1080 con un enlace de descarga. */
export async function descargarImagen(r: ResultadoDiario, enlace: string, dibujar: Dibujar = dibujarTarjeta): Promise<"descargado"> {
  const url = URL.createObjectURL(await dibujar(r, enlace));
  const a = document.createElement("a");
  a.href = url;
  a.download = `reto-${r.numero}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);   // tras empezar la descarga
  return "descargado";
}
