import { TriangleAlert } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

/**
 * «Tengo 18 años o más»: la misma casilla al crear la cuenta y al entrar como invitado. Los botones que la piden ya no se
 * quedan grises sin ella (prueba en el navegador del 2026-12-07, punto 9): al pulsarlos, la casilla sale `resaltada` (de
 * aviso, inválida y descrita por el aviso `idAviso`) y ellos le dan el foco con `ref`. El relleno es el mismo resaltada o
 * no, para que no se mueva nada, y el margen negativo lo compensa: la casilla sigue alineada y en su sitio de siempre.
 */
export function CasillaEdad({ marcada, onCambiar, resaltada = false, idAviso, ref }: {
  marcada: boolean; onCambiar: (marcada: boolean) => void; resaltada?: boolean; idAviso?: string; ref?: Ref<HTMLInputElement>;
}) {
  return (
    <label className={cn("-mx-2 -my-1.5 flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm transition-colors duration-160 ease-salida",
      resaltada && "bg-aviso-suave text-aviso")}>
      <input ref={ref} type="checkbox" checked={marcada} onChange={(e) => onCambiar(e.target.checked)}
        aria-invalid={resaltada || undefined} aria-describedby={resaltada ? idAviso : undefined} className="size-5 accent-[var(--tinta)]" />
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
