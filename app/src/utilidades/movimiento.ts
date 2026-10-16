import { useEffect, useState } from "react";

/**
 * Movimiento de la app (prueba de la revelación, 2026-10-16). Con la API de animaciones del navegador y no con CSS:
 * así respeta el ajuste «Animación del resultado: Siempre» aunque el móvil tenga «Quitar animaciones» (la regla
 * global de CSS para ese caso deja las animaciones CSS en 0 s).
 */
export const SALIDA = "cubic-bezier(0.22, 1, 0.36, 1)";   // entra rápido y se posa: entradas, salidas, revelaciones

/**
 * `true` solo cuando `activo` lleva `ms` seguidos en `true`: para avisos que solo importan si algo tarda (un resultado
 * pendiente). Sin esto, el aviso parpadea los 50 ms que tarda el servidor y la pantalla da un salto.
 */
export function useTrasRetraso(activo: boolean, ms: number): boolean {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    if (!activo) {
      setListo(false);
      return;
    }
    const reloj = window.setTimeout(() => setListo(true), ms);
    return () => window.clearTimeout(reloj);
  }, [activo, ms]);
  return activo && listo;
}

/** Vibración corta (solo Android: en el iPhone las webs no pueden vibrar). Nunca falla. */
export function vibrar(patron: number | number[]) {
  try {
    navigator.vibrate?.(patron);
  } catch {
    /* sin vibración */
  }
}

/** Las partes de un bloque entran en orden de lectura: suben 14 px y aparecen, escalonadas 70 ms. */
export function entrarEscalonado(hijos: Iterable<Element>, { reducir = false, retraso = 0 } = {}) {
  let i = 0;
  for (const hijo of hijos) {
    if (typeof hijo.animate !== "function") return;   // navegadores sin la API (y jsdom): sin animación, todo a la vista
    const desde = reducir ? { opacity: 0 } : { opacity: 0, transform: "translateY(14px)" };
    const hasta = reducir ? { opacity: 1 } : { opacity: 1, transform: "none" };
    hijo.animate([desde, hasta], { duration: reducir ? 200 : 460, delay: retraso + i * 70, easing: SALIDA, fill: "backwards" });
    i++;
  }
}
