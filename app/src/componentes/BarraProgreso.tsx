import { cn } from "../utilidades/cn";

/**
 * Barra de progreso (DESIGN.md): pista de 4 px en hundido, relleno en tinta y extremos redondos, sin texto dentro (la
 * cifra va al lado). El relleno crece con `transform`, nunca con `width`. `valor`, de 0 a 1.
 */
export function BarraProgreso({ valor, etiqueta, className }: { valor: number; etiqueta: string; className?: string }) {
  const v = Math.min(1, Math.max(0, valor));
  return (
    <div role="progressbar" aria-label={etiqueta} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      className={cn("h-1 w-full overflow-hidden rounded-full bg-hundido", className)}>
      <div className="h-full w-full origin-left rounded-full bg-tinta transition-transform duration-460 ease-salida" style={{ transform: `scaleX(${v})` }} />
    </div>
  );
}
