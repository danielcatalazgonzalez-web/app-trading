/**
 * Hace `hacer` justo después del siguiente pintado (un fotograma y una tarea): lo que no hace falta para enseñar la
 * primera pantalla (el acceso, el catálogo, el service worker) no le quita red ni hilo antes de que se vea (brief de
 * calidad, LCP en el móvil). Devuelve cómo cancelarlo.
 */
export function trasPintar(hacer: () => void): () => void {
  let tarea: ReturnType<typeof setTimeout> | undefined;
  const fotograma = requestAnimationFrame(() => {
    tarea = setTimeout(hacer, 0);
  });
  return () => {
    cancelAnimationFrame(fotograma);
    clearTimeout(tarea);
  };
}
