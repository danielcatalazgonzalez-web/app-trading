import { type RefObject, useEffect } from "react";

/**
 * Una barra propia fija abajo (como «tu fila» de Rankings) publica su alto en `--barra-propia`, y el aviso de cookies
 * se coloca encima de ella en vez de taparla (spec del hito 11, §6.2; revisión final). Incluye 12 px de margen.
 */
export function useBarraPropia(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty("--barra-propia", `${el.offsetHeight + 12}px`);
    medir();
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    observador?.observe(el);
    return () => {
      observador?.disconnect();
      raiz.style.removeProperty("--barra-propia");
    };
  }, [ref]);
}
