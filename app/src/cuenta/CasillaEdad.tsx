import { TriangleAlert } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

/**
 * «Tengo 18 años o más»: la misma casilla al crear la cuenta y al entrar como invitado. Los botones que la piden ya no se
 * quedan grises sin ella (prueba en el navegador del 2026-12-07, punto 9): al pulsarlos, la casilla sale `resaltada` (de
 * aviso, inválida y descrita por el aviso `idAviso`) y ellos le dan el foco con `ref`. Resaltada, sin franja de fondo
 * (revisión final de los arreglos 9 a 15: sobresalía de las tarjetas y de los botones): el texto en color de aviso y un
 * anillo en la casilla. La fila no lleva fondo, relleno ni márgenes: queda alineada como siempre y no se mueve nada.
 */
export function CasillaEdad({ marcada, onCambiar, resaltada = false, idAviso, ref }: {
  marcada: boolean; onCambiar: (marcada: boolean) => void; resaltada?: boolean; idAviso?: string; ref?: Ref<HTMLInputElement>;
}) {
  return (
    <label className={cn("flex items-center gap-3 text-sm", resaltada && "text-aviso")}>
      <input ref={ref} type="checkbox" checked={marcada} onChange={(e) => onCambiar(e.target.checked)}
        aria-invalid={resaltada || undefined} aria-describedby={resaltada ? idAviso : undefined}
        className={cn("size-5 accent-[var(--tinta)]", resaltada && "ring-2 ring-aviso")} />
      {T.registro.edad}
    </label>
  );
}

/** Lo que falta para seguir, justo debajo del botón que se pulsó sin ello: «Marca que tienes 18 años o más», «Escribe un email válido». */
export function AvisoFalta({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className={cn("flex items-start gap-1.5 text-sm text-aviso", className)}>
      <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      {children}
    </p>
  );
}
