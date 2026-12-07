import { ESTRATEGIAS, type IdEstrategia, type SetupAntes } from "@app/nucleo";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { Nivel } from "../api/tipos";
import { UNIDAD, formatearDinero, formatearEuros, formatearNumero } from "../graficos/formato";
import { desfaseMinutos, momentoSetup, textoHora, tiempoVela } from "../graficos/tiempo";
import { eurosDeDistancia, spreadTipico, textoLote } from "../lotes";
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
 * precio; al pie, qué es 1 lote en ese activo y lo que se llevará el spread al cerrar («Spread ≈ −129 € (1,9 R) al
 * cerrar», de aviso si pasa de medio stop). En el nivel 2 no se sabe la dirección: van con ± a ambos lados (el spread
 * no: se paga en los dos). `euros={false}` o un activo sin lote conocido: lo mismo en R («Stop −1 R (+1,49 $)»,
 * «Objetivo +1,5 R (−2,24 $)»), para que la distancia no se lea como dinero. `dolaresPorR` (el reto de fondeo, con el
 * riesgo elegido): en $ y la R entre paréntesis («Stop −100 $ (−1 R)», «Objetivo +150 $ (+1,5 R)»), sin la distancia, que
 * ya está en las líneas del gráfico. `spreadR`: el coste exacto del spread en R, si ya se sabe: en el repaso y, revelado
 * el resultado, en el ejercicio y en el reto de fondeo (el mismo que «Incluye el spread» de la tarjeta del resultado).
 * `dolaresSpread` (en el reto, solo con `spreadR`): los $ de 1 R de la tarjeta del resultado, los del cambio del saldo,
 * para que la línea del spread cuadre al céntimo con su «Incluye el spread»; el stop y el objetivo siguen con
 * `dolaresPorR`, lo que se jugó.
 */
export function DatosSetup({ antes, nivel, zona, euros = true, dolaresPorR = null, spreadR = null, dolaresSpread = null }: {
  antes: SetupAntes; nivel: Nivel; zona: string; euros?: boolean; dolaresPorR?: number | null; spreadR?: number | null;
  dolaresSpread?: number | null;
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
  // Sin el coste exacto, una estimación con «≈»: el spread típico entre el stop, la cuenta de la fábrica al simular
  // (`resultado.py`). Pero el stop del «antes» va multiplicado por un factor secreto de cada setup, entre 0,8 y 1,25
  // (auditoría del 2026-11-04, §3.2.3), así que puede desviarse hasta un 25 %; pedirle la cifra al servidor lo revelaría.
  // Sus euros, los del spread típico con 1 lote, fijos en cada activo: sacados de la R por el stop, el ruido de coma
  // flotante cambiaba de un setup a otro el redondeo de los que caen en ,5 (los 37,5 € del DAX). Los del exacto, su R por
  // lo que vale 1 R: la cuenta de «Incluye el spread» del resultado, para que cuadren.
  const tipico = spreadTipico(antes.activo);
  const eurosPorR = lote ? eurosDeDistancia(antes.activo, antes.stop) : null;
  const spread = spreadR !== null ? { r: spreadR, euros: eurosPorR === null ? null : spreadR * eurosPorR }
    : tipico !== null ? { r: tipico / antes.stop, euros: lote ? eurosDeDistancia(antes.activo, tipico) : null }
    : null;
  // La R del spread, redondeada una vez y la misma para la cifra y para el aviso: un decimal («1,9 R») y dos por debajo de
  // 0,1 R («0,05 R»: con uno saldría «0,1 R»). Con la R sin redondear salían «0,10 R» (de 0,095 a 0,1) y «0,5 R» de aviso
  // (hasta 0,55) junto a «0,5 R» en gris (0,5 justo).
  const decimales = spread !== null && Number(spread.r.toFixed(2)) < 0.1 ? 2 : 1;
  const rSpread = spread === null ? 0 : Number(spread.r.toFixed(decimales));
  const enRSpread = (valor: number) => `${formatearNumero(valor, decimales, false)}${UNIDAD}R`;
  // con el coste exacto, en el reto, los $ de 1 R del resultado: la misma cuenta que su «Incluye el spread»
  const dolaresDelSpread = dolaresPorR !== null && spreadR !== null ? dolaresSpread ?? dolaresPorR : dolaresPorR;
  const textoSpread = ({ r, euros }: { r: number; euros: number | null }) => {
    const dinero = dolaresDelSpread !== null ? formatearDinero(-r * dolaresDelSpread, "$") : euros !== null ? formatearEuros(-euros) : null;
    return T.ejercicio.spread(dinero === null ? enRSpread(-rSpread) : `${dinero} (${enRSpread(rSpread)})`, spreadR === null);
  };
  const spreadAlto = rSpread > 0.5;   // más de medio stop (el que se lee): que no pase inadvertido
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
      {spread === null
        ? <p className="mt-1.5 text-[11px] text-gris">{T.ejercicio.sinSpread}</p>
        : (
          // de aviso, también en negrita y con el icono: que no dependa solo del color
          <p className={cn("mt-1.5 text-[11px]", spreadAlto ? "flex items-center gap-1 font-bold text-aviso" : "text-gris")}>
            {spreadAlto && <TriangleAlert aria-hidden size={12} className="shrink-0" />}
            {textoSpread(spread)}
          </p>
        )}
    </div>
  );
}
