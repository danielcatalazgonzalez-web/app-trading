import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../utilidades/cn";

/** Opción que se activa o desactiva (dentro de los paneles de filtros). */
export function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={cn("rounded-full border px-3 py-1.5 text-sm transition",
        activo ? "border-tinta bg-tinta text-suelo" : "border-linea bg-papel text-tinta hover:border-gris")}>
      {children}
    </button>
  );
}

/** Valor elegido, con su botón para quitarlo (en las filas de filtros). */
export function Etiqueta({ children, onQuitar, textoQuitar }: { children: ReactNode; onQuitar: () => void; textoQuitar: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-tinta py-1 pr-1 pl-3 text-xs text-suelo">
      {children}
      <button type="button" onClick={onQuitar} aria-label={textoQuitar} className="rounded-full p-0.5 hover:bg-tinta-2">
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  );
}
