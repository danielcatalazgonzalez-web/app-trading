import type { Division, Rango } from "../api/tipos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { nombreDivision } from "./formato";

/** La escala de materiales (DESIGN.md, Rango): el color solo vive en el punto de la insignia, nunca en texto ni fondos. */
export const PUNTO_RANGO: Record<Rango, string> = {
  principiante: "bg-gris", intermedio: "bg-rango-bronce", avanzado: "bg-rango-plata", experto: "bg-rango-oro", maestro: "bg-rango-amatista",
};

/** El punto de 7 px del color de un rango (también en la escalera de «Tu rango»). */
export function PuntoRango({ rango }: { rango: Rango }) {
  return <span aria-hidden="true" data-punto-rango={rango} className={cn("size-[7px] shrink-0 rounded-full", PUNTO_RANGO[rango])} />;
}

/**
 * Insignia de rango (DESIGN.md): píldora de 22 px con el punto del color del rango y «Avanzado II»; Leyenda invierte
 * (tinta con texto de suelo), no lleva punto y es el único texto con el brillo que recorre las letras. Sin `rango`, solo Leyenda (las filas del ranking no traen el rango).
 */
export function InsigniaRango({ rango, division, leyenda, className }: { rango?: Rango; division?: Division; leyenda: boolean; className?: string }) {
  const base = "inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full px-[9px] text-xs leading-none font-semibold whitespace-nowrap";
  if (leyenda) {
    return (
      <span className={cn(base, "bg-tinta text-suelo", className)}>
        <span className="brillo-leyenda">{T.rangos.leyenda}<span aria-hidden="true" className="brillo-leyenda-luz">{T.rangos.leyenda}</span></span>
      </span>
    );
  }
  if (!rango || !division) return null;
  return (
    <span className={cn(base, "border border-linea bg-papel text-tinta-2", className)}>
      <PuntoRango rango={rango} />
      {nombreDivision(rango, division)}
    </span>
  );
}
