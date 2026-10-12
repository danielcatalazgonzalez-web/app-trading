import { ESTRATEGIAS, type IdEstrategia, type SetupAntes } from "@app/nucleo";
import type { ReactNode } from "react";
import type { Nivel } from "../api/tipos";
import { formatearNumero } from "../graficos/formato";
import { desfaseMinutos, momentoSetup, textoHora, tiempoVela } from "../graficos/tiempo";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

function Dato({ nombre, clase, children }: { nombre: string; clase?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-gris">{nombre}</dt>
      <dd className={cn("cifras flex flex-wrap items-baseline gap-x-1 text-sm", clase)}>{children}</dd>
    </div>
  );
}

/**
 * Tarjeta del setup: la dirección (en el nivel 1) con el activo, la línea «estilo · estrategia · hora» y, en tres
 * columnas que no se parten, stop, objetivo y ratio. En el nivel 2 no se sabe la dirección: van con ± a ambos lados.
 */
export function DatosSetup({ antes, nivel, zona }: { antes: SetupAntes; nivel: Nivel; zona: string }) {
  const hora = textoHora(tiempoVela(momentoSetup(antes.dia_semana, antes.hora_utc), 0, desfaseMinutos(zona)));
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia]?.nombre ?? antes.estrategia;
  const conDireccion = nivel === 1 && !!antes.direccion;
  const signo = antes.direccion === "venta" ? -1 : 1;
  const distancia = (valor: number) => (
    <>
      <span>{conDireccion ? formatearNumero(valor, antes.decimales) : `±${formatearNumero(Math.abs(valor), antes.decimales, false)}`}</span>{" "}
      <span className="text-[11px] text-gris">{antes.unidad}</span>
    </>
  );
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
      <p className="mt-1 text-xs text-gris">{antes.estilo === "intradia" ? "intradía" : "swing"} · {estrategia} · {hora}</p>
      <dl className="mt-2 grid grid-cols-3 gap-2 border-t border-linea pt-2">
        <Dato nombre={T.ejercicio.stop} clase={conDireccion ? "text-baja" : undefined}>{distancia(-signo * antes.stop)}</Dato>
        <Dato nombre={T.ejercicio.objetivo} clase={conDireccion ? "text-sube" : undefined}>{distancia(signo * antes.objetivo)}</Dato>
        <Dato nombre={T.ejercicio.ratio}>{`1:${String(antes.ratio).replace(".", ",")}`}</Dato>
      </dl>
      {!conDireccion && <p className="mt-1.5 text-[11px] text-gris">{T.ejercicio.ambosLados}</p>}
    </div>
  );
}
