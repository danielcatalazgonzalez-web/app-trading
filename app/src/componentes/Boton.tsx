import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { cn } from "../utilidades/cn";

export type VarianteBoton = "principal" | "secundario" | "tinta" | "fantasma" | "enlace";

const VARIANTES: Record<VarianteBoton, string> = {
  principal: "bg-tinta text-suelo hover:bg-tinta-2",
  // sobre papel, el borde es lo único que lo delimita: pasa a línea fuerte (3:1, DESIGN.md)
  secundario: "border border-linea in-[.bg-papel]:border-linea-fuerte bg-papel text-tinta hover:bg-hundido",
  tinta: "bg-tinta text-suelo hover:brightness-110",
  fantasma: "text-gris hover:bg-hundido hover:text-tinta",
  enlace: "text-gris hover:text-tinta",                  // solo se ilumina el texto, sin recuadro
};
// al pulsar, cede un poco y vuelve en 150 ms (rápido: se pulsa muchas veces); solo transform y colores
const BASE = "inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition-[transform,background-color,color,filter] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] disabled:opacity-50";

export function Boton({ variante = "secundario", className, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: VarianteBoton }) {
  return <button type="button" className={cn(BASE, VARIANTES[variante], className)} {...resto} />;
}

/** El sitio que ocupará un botón con ese texto, vacío y oculto: mientras carga una tarjeta, para que al llegar no mueva nada. */
export function HuecoBoton({ children, className }: { children: ReactNode; className?: string }) {
  return <span aria-hidden="true" className={cn(BASE, "invisible", className)}>{children}</span>;
}

export function BotonEnlace({ variante = "secundario", className, children, ...resto }: LinkProps & { variante?: VarianteBoton; children: ReactNode }) {
  return <Link className={cn(BASE, VARIANTES[variante], className)} {...resto}>{children}</Link>;
}
