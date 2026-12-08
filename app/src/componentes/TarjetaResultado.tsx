import { useEffect, useRef } from "react";
import type { Explicacion } from "../explicacion";
import { type Moneda, formatearDinero, formatearR } from "../graficos/formato";
import type { VistaResultado } from "../resultado";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { entrarEscalonado } from "../utilidades/movimiento";
import { CifraAnimada } from "./CifraAnimada";
import { CambioPuntos } from "../rangos/CambioPuntos";

/**
 * `animar`: acaba de revelarse (el precio tocó stop u objetivo): la tarjeta entra en orden de lectura y el importe
 * cuenta hasta su valor. `reducir`: el móvil pide menos animaciones (sin desplazamientos ni cuenta, solo aparece).
 * `moneda`: la del importe (euros con 1 lote; en el reto de fondeo, los $ del saldo). `puntos`: el cambio de la
 * puntuación de ese setup (spec del hito 8, §9), si puntuó.
 */
export function TarjetaResultado({ vista, explicacion, animar = false, reducir = false, moneda = "€", puntos = null }: {
  vista: VistaResultado; explicacion: Explicacion; animar?: boolean; reducir?: boolean; moneda?: Moneda; puntos?: number | null;
}) {
  const caja = useRef<HTMLElement>(null);
  useEffect(() => {
    if (animar && caja.current) entrarEscalonado(caja.current.children, { reducir });
  }, []);   // solo al aparecer
  const filas: [string, string][] = [
    [T.resultado.senal(T.explicacion.graficos[explicacion.tfSenal]), explicacion.porQue],
    [T.resultado.contexto(T.explicacion.graficos[explicacion.tfContexto]), explicacion.contexto],
    [T.resultado.indicadores, explicacion.indicadores], [T.resultado.dificultad, explicacion.dificultad],
  ];
  const contar = animar && !reducir;
  const dinero = (v: number) => formatearDinero(v, moneda);
  return (
    <section ref={caja} aria-live="polite" className="flex flex-col gap-3 rounded-xl border border-linea bg-papel p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-gris">{vista.titular}</p>
        {/* con dinero: el importe en grande y la R (la que usa el veredicto frente al azar) debajo, en pequeño */}
        <div className={cn("flex flex-col items-end", vista.r > 0 ? "text-sube" : vista.r < 0 ? "text-baja" : "text-tinta")}>
          <p className="cifra-grande">
            {vista.importe === null
              ? <CifraAnimada valor={vista.r} formatear={formatearR} animar={contar} />
              : <CifraAnimada valor={vista.importe} formatear={dinero} animar={contar} />}
          </p>
          {vista.importe !== null && <p className="cifras mt-1 text-xs text-gris">{formatearR(vista.r)}</p>}
          {vista.spread !== null && <p className="mt-0.5 text-[11px] text-gris">{T.resultado.spread(dinero(vista.spread))}</p>}
          {puntos !== null && <CambioPuntos puntos={puntos} className="mt-1 text-sm" />}
        </div>
      </div>
      {vista.frase && <p className="text-sm font-semibold">{vista.frase}</p>}
      <dl className="grid gap-2 text-sm text-tinta-2">
        {filas.map(([titulo, texto]) => (
          <div key={titulo}>
            <dt className="font-bold text-tinta">{titulo}</dt>
            <dd className="m-0">{texto}</dd>
          </div>
        ))}
      </dl>
      <p className="border-l-2 border-acento pl-3 text-xs text-gris">{T.resultado.aviso}</p>
    </section>
  );
}
