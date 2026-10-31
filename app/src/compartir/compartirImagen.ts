/** El móvil o la tableta: el puntero principal es táctil. */
const esTactil = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/**
 * Comparte una imagen hecha en el dispositivo (spec del 2026-10-29, §4.1 y §4.6): en el móvil, con el botón de compartir
 * del sistema si el navegador puede compartir ficheros; en el ordenador, o si no puede, la descarga (Chrome en Windows
 * sabe compartir ficheros, pero ahí se espera un fichero). Nunca se sube a ningún sitio. Cerrar el diálogo de compartir
 * no descarga nada.
 */
export async function compartirImagen(imagen: Blob, nombre: string): Promise<"compartida" | "descargada" | "cancelada"> {
  const fichero = new File([imagen], nombre, { type: "image/png" });
  if (esTactil() && typeof navigator.canShare === "function" && typeof navigator.share === "function" && navigator.canShare({ files: [fichero] })) {
    try {
      await navigator.share({ files: [fichero] });
      return "compartida";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelada";
      // otro fallo (p. ej. sin permiso para compartir ficheros): se descarga
    }
  }
  const url = URL.createObjectURL(imagen);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);   // tras empezar la descarga
  return "descargada";
}
