import { ESTRATEGIAS, type IdEstrategia, type SetupAntes } from "@app/nucleo";
import type { ReactNode } from "react";
import type { Nivel } from "../api/tipos";
import { UNIDAD, formatearDinero, formatearEuros, formatearNumero } from "../graficos/formato";
import { desfaseMinutos, momentoSetup, textoHora, tiempoVela } from "../graficos/tiempo";
import { eurosDeDistancia, textoLote } from "../lotes";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

function Dato({ nombre, clase, children }: { nombre: string; clase?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-gris">{nombre}</dt>
      <dd className={cn("cifras flex flex-col text-sm", clase)}>{children}</dd>
    </div>
  );
}

/**
 * Tarjeta del setup: la dirección (en el nivel 1) con el activo, la línea «estilo · estrategia · hora» y, en tres
 * columnas, stop, objetivo y ratio. El stop y el objetivo van en euros con 1 lote (lo que se pierde o se gana: el
 * stop siempre con −, también en una venta) y, debajo entre paréntesis, la distancia, con el signo hacia donde va el
 * precio; al pie, qué es 1 lote en ese activo. En el nivel 2 no se sabe la dirección: van con ± a ambos lados.
 * `euros={false}` o un activo sin lote conocido: lo mismo en R («Stop −1 R (+1,49 $)», «Objetivo +1,5 R (−2,24 $)»), para
 * que la distancia no se lea como dinero. `dolaresPorR` (el reto de fondeo, con el riesgo elegido): en $ y la R entre
 * paréntesis («Stop −100 $ (−1 R)», «Objetivo +150 $ (+1,5 R)»), sin la distancia, que ya está en las líneas del gráfico.
 */
export function DatosSetup({ antes, nivel, zona, euros = true, dolaresPorR = null }: {
  antes: SetupAntes; nivel: Nivel; zona: string; euros?: boolean; dolaresPorR?: number | null;
}) {
  const hora = textoHora(tiempoVela(momentoSetup(antes.dia_semana, antes.hora_utc), 0, desfaseMinutos(zona)));
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia]?.nombre ?? antes.estrategia;
  const conDireccion = nivel === 1 && !!antes.direccion;
  const signo = antes.direccion === "venta" ? -1 : 1;
  const lote = euros && dolaresPorR === null ? textoLote(antes.activo) : null;
  const conSigno = (texto: string) => (conDireccion ? texto : `±${texto.replace(/^[+−]/, "")}`);
  const enR = (r: number) => `${formatearNumero(r, 2).replace(/,?0+$/, "")}${UNIDAD}R`;   // «−1 R», «+1,5 R»
  const distancia = (valor: number, ganancia: boolean) => {
    if (dolaresPorR !== null) {
      return (
        <>
          <span className="text-base leading-tight">{conSigno(formatearDinero(ganancia ? dolaresPorR * antes.ratio : -dolaresPorR, "$"))}</span>{" "}
          <span className="text-[11px] text-gris">({conSigno(enR(ganancia ? antes.ratio : -1))})</span>
        </>
      );
    }
    const texto = `${conSigno(formatearNumero(valor, antes.decimales))}${UNIDAD}${antes.unidad}`;
    const euros = lote ? eurosDeDistancia(antes.activo, Math.abs(valor)) : null;
    const enEuros = euros === null ? null : ganancia ? euros : -euros;
    const grande = enEuros === null ? enR(ganancia ? antes.ratio : -1) : formatearEuros(enEuros);
    return (
      <>
        <span className="text-base leading-tight">{conSigno(grande)}</span>{" "}
        <span className="text-[11px] text-gris">({texto})</span>
      </>
    );
  };
  return (
    <div className="rounded-xl border border-linea bg-papel px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {conDireccion && (
          <span className={cn("rounded-full px-2.5 py-0.5 font-titular text-base leading-tight", antes.direccion === "compra" ? "bg-sube-suave text-sube" : "bg-baja-suave text-baja")}>
            {antes.direccion === "compra" ? T.ejercicio.compra : T.ejercicio.venta}
          </span>
        )}
        <span className="font-bold">{antes.nombre}</span>
      </div>
      <p className="mt-1 text-xs text-gris">{T.filtros.estilos[antes.estilo] ?? antes.estilo} · {estrategia} · {hora}</p>
      <dl className="mt-2 grid grid-cols-3 gap-2 border-t border-linea pt-2">
        <Dato nombre={T.ejercicio.stop} clase={conDireccion ? "text-baja" : undefined}>{distancia(-signo * antes.stop, false)}</Dato>
        <Dato nombre={T.ejercicio.objetivo} clase={conDireccion ? "text-sube" : undefined}>{distancia(signo * antes.objetivo, true)}</Dato>
        <Dato nombre={T.ejercicio.ratio}>{`1:${String(antes.ratio).replace(".", ",")}`}</Dato>
      </dl>
      {!conDireccion && <p className="mt-1.5 text-[11px] text-gris">{T.ejercicio.ambosLados}</p>}
      {lote && <p className="mt-1.5 text-[11px] text-gris">{lote}</p>}
      <p className="mt-1.5 text-[11px] text-gris">{T.ejercicio.sinSpread}</p>
    </div>
  );
}
