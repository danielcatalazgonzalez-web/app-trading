import { X } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "../utilidades/cn";

/** Opción que se activa o desactiva (dentro de los paneles de filtros). Reenvía el resto de props (p. ej. un candado). */
export function Chip({ activo, onClick, children, ...resto }: { activo: boolean; onClick: () => void; children: ReactNode }
  & Omit<ComponentPropsWithRef<"button">, "onClick" | "children">) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick} {...resto}
      className={cn("rounded-full border px-3 py-1.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-linea duration-160",
        activo ? "border-tinta bg-tinta text-suelo" : "border-linea bg-papel text-tinta hover:border-gris")}>
      {children}
    </button>
  );
}

/**
 * Valor elegido, con su botón para quitarlo (en las filas de filtros). `suave`: en gris, sin tanto peso (sobre el
 * gráfico). `colores`: un punto por línea, del color con que se dibuja (la leyenda de los indicadores).
 */
export function Etiqueta({ children, onQuitar, textoQuitar, suave = false, colores = [] }: {
  children: ReactNode; onQuitar: () => void; textoQuitar: string; suave?: boolean; colores?: string[];
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-xs",
      suave ? "border border-linea bg-hundido text-tinta" : "bg-tinta text-suelo")}>
      {colores.length > 0 && (
        <span aria-hidden="true" className="mr-0.5 flex items-center gap-0.5">
          {colores.map((color, i) => <span key={i} data-punto className="size-2 rounded-full" style={{ backgroundColor: color }} />)}
        </span>
      )}
      {children}
      <button type="button" onClick={onQuitar} aria-label={textoQuitar} className={cn("rounded-full p-0.5", suave ? "hover:bg-linea" : "hover:bg-tinta-2")}>
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  );
}
