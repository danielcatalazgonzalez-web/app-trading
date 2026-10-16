import { useEffect, useRef } from "react";

export interface SenalLatido { clave: string; bueno: boolean; fuerte: boolean }

/**
 * El borde de la pantalla late al terminar de revelarse el resultado (o al saltar la animación), como cuando en un
 * juego te queda poca vida: rojo si es malo para ti, verde si es bueno. Fuerte si entraste (te jugabas algo), suave si no.
 * Lo malo late dos veces (un latido de corazón); lo bueno, un brillo. Nunca tapa nada: sin eventos de puntero.
 */
export function Latido({ senal, reducir }: { senal: SenalLatido | null; reducir: boolean }) {
  const capa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = capa.current;
    if (!senal || !el || typeof el.animate !== "function") return;
    const color = senal.bueno ? "var(--sube)" : "var(--baja)";
    const fuerza = senal.fuerte ? 1 : 0.5;
    el.style.setProperty("--latido", color);
    el.style.setProperty("--fuerza", String(fuerza));
    const fotogramas = reducir
      ? [{ opacity: 0 }, { opacity: 0.8, offset: 0.2 }, { opacity: 0 }]
      : !senal.bueno
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0.3, offset: 0.28 }, { opacity: 0.85, offset: 0.4 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 1, offset: 0.16 }, { opacity: 0 }];
    const animacion = el.animate(fotogramas, { duration: reducir ? 520 : senal.bueno ? 950 : 1250, easing: "ease-out" });
    return () => animacion.cancel();
  }, [senal, reducir]);
  return (
    <div ref={capa} aria-hidden="true" data-latido=""
      className="pointer-events-none fixed inset-0 z-[35] opacity-0"
      style={{
        background: "radial-gradient(ellipse 115% 85% at 50% 45%, transparent 50%, color-mix(in srgb, var(--latido) calc(var(--fuerza) * 55%), transparent) 100%)",
        boxShadow: "inset 0 0 0 2px color-mix(in srgb, var(--latido) calc(var(--fuerza) * 70%), transparent), inset 0 0 80px 14px color-mix(in srgb, var(--latido) calc(var(--fuerza) * 40%), transparent)",
      }} />
  );
}
