import { type ReactNode, useEffect, useRef } from "react";
import { entrarEscalonado } from "../utilidades/movimiento";

/** Un bloque que entra al aparecer (sube y aparece), tras `retraso` ms: los botones, cuando ya se ha ido la barra. */
export function Aparece({ retraso, reducir, className, children }: { retraso: number; reducir: boolean; className?: string; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (caja.current) entrarEscalonado([caja.current], { reducir, retraso });
  }, []);   // solo al aparecer
  return <div ref={caja} className={className}>{children}</div>;
}
