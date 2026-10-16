import { useEffect } from "react";
import { useOutletContext } from "react-router";

/** Lo que el marco pasa a cada pantalla: de qué ruta se llegó (con la flecha, un enlace o «atrás»). */
export interface ContextoMarco { rutaAnterior: string | null }

export const useRutaAnterior = () => useOutletContext<ContextoMarco | undefined>()?.rutaAnterior ?? null;

/**
 * Al volver del repaso de un setup (`${base}/<setup>`) a su lista, la lista se abre con ese setup a la vista, no arriba
 * del todo: con 30 a 100 setups, si no, se pierde el sitio. Cada fila lleva `id={idFila(setup)}`.
 */
export function useVolverAlSetup(base: string, lista: boolean) {
  const anterior = useRutaAnterior();
  useEffect(() => {
    if (!lista || !anterior?.startsWith(`${base}/`)) return;
    document.getElementById(idFila(anterior.slice(base.length + 1)))?.scrollIntoView({ block: "center" });
  }, [base, lista, anterior]);
}

export const idFila = (setup: string) => `setup-${setup}`;
