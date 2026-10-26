import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { formatearPuntos } from "./formato";

/** El cambio de puntuación de un setup (spec del hito 8, §9): «+12» en verde, «−8» en rojo y «±0» en gris. */
export function CambioPuntos({ puntos, className }: { puntos: number; className?: string }) {
  const texto = formatearPuntos(puntos);
  return (
    <span aria-label={T.rangos.puntos(texto)} className={cn("cifras font-bold", puntos > 0 ? "text-sube" : puntos < 0 ? "text-baja" : "text-gris", className)}>
      {texto}
    </span>
  );
}
