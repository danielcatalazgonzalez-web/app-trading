import { T } from "../textos";
import { formatearPuntuacion } from "./formato";

const ANCHO = 600;
const ALTO = 180;
const MARGEN = 8;

/** La puntuación, un punto por día (como la curva del saldo del reto: SVG en línea, sin bibliotecas). */
export function GraficaPuntuacion({ puntos, titulo = T.rangos.grafica }: { puntos: { fecha: string; puntuacion: number }[]; titulo?: string }) {
  if (puntos.length === 0) return <p className="text-sm text-gris">{T.rangos.sinGrafica}</p>;
  const valores = puntos.map((p) => p.puntuacion);
  const max = Math.max(...valores) + 10;
  const min = Math.min(...valores) - 10;
  const x = (i: number) => MARGEN + (i / Math.max(1, puntos.length - 1)) * (ANCHO - 2 * MARGEN);
  const y = (v: number) => MARGEN + ((max - v) / (max - min || 1)) * (ALTO - 2 * MARGEN);
  const primero = puntos[0];
  const ultimo = puntos.at(-1)!;
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="etiqueta">{titulo}</figcaption>
      <svg role="img" aria-label={`${titulo}: ${formatearPuntuacion(primero.puntuacion)} → ${formatearPuntuacion(ultimo.puntuacion)}`}
        viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" className="h-44 w-full rounded-xl bg-hundido">
        <polyline fill="none" className="stroke-tinta" strokeWidth={2} vectorEffect="non-scaling-stroke"
          points={(puntos.length === 1 ? [primero, primero] : puntos).map((p, i) => `${x(i)},${y(p.puntuacion)}`).join(" ")} />
      </svg>
      <p className="cifras flex justify-between text-xs text-gris"><span>{primero.fecha}</span><span>{ultimo.fecha}</span></p>
    </figure>
  );
}
