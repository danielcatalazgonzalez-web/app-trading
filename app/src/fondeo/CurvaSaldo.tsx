import { T } from "../textos";
import { formatearDolares } from "./formato";

const ANCHO = 600;
const ALTO = 200;
const MARGEN = 8;

/**
 * La curva del saldo del reto (empieza en el capital) con las líneas del objetivo (+10 %) y del límite total (−10 %).
 * El límite diario cambia cada día y no se dibuja. En el torneo (`objetivo` a false) no hay objetivo. SVG en línea, sin
 * bibliotecas.
 */
export function CurvaSaldo({ capital, curva, objetivo: conObjetivo = true }: { capital: number; curva: number[]; objetivo?: boolean }) {
  const puntos = [capital, ...curva];
  const objetivo = Math.round(capital * 1.1);
  const total = Math.round(capital * 0.9);
  const max = Math.max(conObjetivo ? objetivo : capital, ...puntos);
  const min = Math.min(total, ...puntos);
  const x = (i: number) => MARGEN + (i / Math.max(1, puntos.length - 1)) * (ANCHO - 2 * MARGEN);
  const y = (v: number) => MARGEN + ((max - v) / (max - min || 1)) * (ALTO - 2 * MARGEN);
  const linea = (v: number, clase: string) => (
    <line x1={MARGEN} x2={ANCHO - MARGEN} y1={y(v)} y2={y(v)} className={clase} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
  );
  return (
    <figure className="flex flex-col gap-1">
      <svg role="img" aria-label={T.fondeo.curva(formatearDolares(capital), formatearDolares(puntos.at(-1)!))}
        viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" className="h-48 w-full rounded-xl bg-hundido">
        {conObjetivo && linea(objetivo, "stroke-sube")}
        {linea(total, "stroke-baja")}
        <polyline fill="none" className="stroke-tinta" strokeWidth={2} vectorEffect="non-scaling-stroke"
          points={puntos.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
      </svg>
      <figcaption className="cifras flex justify-between text-xs text-gris">
        <span className="text-baja">{T.fondeo.lineaTotal(formatearDolares(total))}</span>
        {conObjetivo && <span className="text-sube">{T.fondeo.lineaObjetivo(formatearDolares(objetivo))}</span>}
      </figcaption>
    </figure>
  );
}
