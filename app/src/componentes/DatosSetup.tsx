import { ESTRATEGIAS, type IdEstrategia, type SetupAntes } from "@app/nucleo";
import type { Nivel } from "../api/tipos";
import { formatearDistancia, formatearNumero } from "../graficos/formato";
import { desfaseMinutos, momentoSetup, textoHora, tiempoVela } from "../graficos/tiempo";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

/** La dirección (en el nivel 1) y las líneas «activo · estilo · estrategia · hora» y «stop · objetivo · ratio» del setup. */
export function DatosSetup({ antes, nivel, zona }: { antes: SetupAntes; nivel: Nivel; zona: string }) {
  const hora = textoHora(tiempoVela(momentoSetup(antes.dia_semana, antes.hora_utc), 0, desfaseMinutos(zona)));
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia]?.nombre ?? antes.estrategia;
  const signo = antes.direccion === "venta" ? -1 : 1;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {nivel === 1 && antes.direccion && (
        <span className={cn("rounded-full px-3 py-1 font-titular text-xl", antes.direccion === "compra" ? "bg-sube-suave text-sube" : "bg-baja-suave text-baja")}>
          {antes.direccion === "compra" ? T.ejercicio.compra : T.ejercicio.venta}
        </span>
      )}
      <div className="text-xs leading-relaxed text-gris">
        <p>{antes.nombre} · {antes.estilo === "intradia" ? "intradía" : "swing"} · {estrategia} · {hora}</p>
        <p className="cifras">
          {nivel === 1 && antes.direccion ? (
            <>
              <span className="text-baja">stop {formatearDistancia(-signo * antes.stop, antes.unidad, antes.decimales)}</span>
              {" · "}<span className="text-sube">obj. {formatearDistancia(signo * antes.objetivo, antes.unidad, antes.decimales)}</span>
            </>
          ) : (
            <>
              stop {formatearNumero(antes.stop, antes.decimales, false)} {antes.unidad} · obj. {formatearNumero(antes.objetivo, antes.decimales, false)} {antes.unidad} ({T.ejercicio.ambosLados})
            </>
          )}
          {" · "}{T.ejercicio.ratio(antes.ratio)}
        </p>
      </div>
    </div>
  );
}
