const CLAVE = "ultima-recarga-por-pieza";

/**
 * Tras publicar una versión nueva con la app abierta, las piezas de la anterior (las pantallas que se descargan al
 * entrar, auditoría del 2026-11-04, §3.3.5) ya no existen, y React Router enseñaría su pantalla de error, en inglés. Vite
 * lo avisa con «vite:preloadError» y la app recarga para traer la versión nueva; como mucho una vez por minuto, para no
 * entrar en un bucle si la pieza falla por otra cosa (revisión final de la auditoría).
 */
export function recargarSiFaltaPieza(ventana: Window = window, ahora: () => number = Date.now): void {
  ventana.addEventListener("vite:preloadError", (evento) => {
    if (ahora() - Number(ventana.sessionStorage.getItem(CLAVE) ?? 0) < 60_000) return;
    ventana.sessionStorage.setItem(CLAVE, String(ahora()));
    evento.preventDefault();
    ventana.location.reload();
  });
}
