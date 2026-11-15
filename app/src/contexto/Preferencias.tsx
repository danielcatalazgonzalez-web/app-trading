import { type ReactNode, createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { type Preferencias, guardarPreferencias, leerPreferencias } from "../preferencias";

interface ValorPreferencias {
  preferencias: Preferencias;
  cambiar: (cambios: Partial<Preferencias>) => void;
}
const Contexto = createContext<ValorPreferencias | null>(null);

export function ProveedorPreferencias({ children }: { children: ReactNode }) {
  const [preferencias, setPreferencias] = useState(() => leerPreferencias());
  const cambiar = useCallback((cambios: Partial<Preferencias>) => setPreferencias((p) => ({ ...p, ...cambios })), []);
  useEffect(() => guardarPreferencias(preferencias), [preferencias]);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle("claro", preferencias.modo === "claro");
    html.classList.toggle("oscuro", preferencias.modo === "oscuro");
    html.classList.toggle("daltonico", preferencias.daltonico);
  }, [preferencias.modo, preferencias.daltonico]);
  return <Contexto.Provider value={{ preferencias, cambiar }}>{children}</Contexto.Provider>;
}

export function usePreferencias(): ValorPreferencias {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("Falta ProveedorPreferencias");
  return valor;
}

export function useMediaQuery(consulta: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const lista = window.matchMedia(consulta);
      lista.addEventListener("change", avisar);
      return () => lista.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
  );
}

export const useEsMovil = () => useMediaQuery("(max-width: 767px)");

/** Sin animar el resultado si el móvil pide menos animaciones, salvo que Ajustes diga «Siempre». */
export function useSinAnimarResultado(): boolean {
  const sistema = useMediaQuery("(prefers-reduced-motion: reduce)");
  return sistema && usePreferencias().preferencias.animacion !== "siempre";
}

/** ¿Se ve en oscuro? (elegido a mano, o el del sistema) */
export function useModoOscuro(): boolean {
  const { preferencias } = usePreferencias();
  const sistema = useMediaQuery("(prefers-color-scheme: dark)");
  return preferencias.modo === "oscuro" || (preferencias.modo === "sistema" && sistema);
}
