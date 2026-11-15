import type { ReactNode } from "react";
import type { EstadoReto } from "../api/tipos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { fechaCierre } from "../rangos/formato";
import { formatearPuntosCompetitivo } from "./competitivo";
import { formatearDolares } from "./formato";

/**
 * Arriba del reto (spec del hito 7, §9): «Día 7 de 22 · 3 de 5 hoy» con la acción de salir (como en el ejercicio),
 * el saldo, el resultado del día y una barra del límite total (−10 %) al objetivo (+10 %) con la marca del límite diario.
 * En el competitivo no hay objetivo (spec del hito 8, §8.2): la barra llega hasta el +10 % o hasta donde vaya el saldo,
 * sin nombrarlo; ni días del mes (§17): «Setup 31», y debajo su puesto, sus puntos y lo que lleva para clasificar.
 * `previsto` (mientras se elige el riesgo, en céntimos): lo que se perdería en el stop y se ganaría en el objetivo; el
 * relleno acaba donde dejaría el stop, con un tramo rojo hasta el saldo y uno verde hasta donde llevaría el objetivo.
 */
export function CabeceraReto({ reto, accion, previsto = null }: {
  reto: EstadoReto; accion?: ReactNode; previsto?: { stop: number; objetivo: number } | null;
}) {
  const torneo = reto.modo === "torneo";
  const objetivo = Math.round(reto.capital * 1.1);
  const tope = torneo ? Math.max(objetivo, reto.saldo + (previsto?.objetivo ?? 0)) : objetivo;
  const total = Math.round(reto.capital * 0.9);
  const diario = Math.round(reto.saldoInicioDia * 0.95);
  const posicion = (v: number) => Math.min(100, Math.max(0, ((v - total) / (tope - total)) * 100));
  const hoy = reto.saldo - reto.saldoInicioDia;
  const relleno = previsto ? reto.saldo - previsto.stop : reto.saldo;
  const tramo = (desde: number, hasta: number) => ({ left: `${posicion(desde)}%`, width: `${posicion(hasta) - posicion(desde)}%` });
  const etiqueta = (torneo ? T.fondeo.barraTorneo(formatearDolares(reto.saldo), formatearDolares(diario), formatearDolares(total))
    : T.fondeo.barra(formatearDolares(reto.saldo), formatearDolares(objetivo), formatearDolares(diario), formatearDolares(total)))
    + (previsto ? T.fondeo.barraPrevista(formatearDolares(reto.saldo - previsto.stop), formatearDolares(reto.saldo + previsto.objetivo)) : "");
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="cifras flex-1 text-xs text-gris">
          {torneo ? T.torneo.setupN(reto.respondidos + 1) : T.fondeo.dia(reto.dia, reto.dias, reto.hoy, reto.hoyTotal)}
        </span>
        {accion}
      </div>
      {reto.torneo && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gris">
          <span className="rounded-full bg-tinta px-2 py-0.5 font-bold text-papel">{T.torneo.distintivo}</span>
          {reto.torneo.puesto !== null && <span className="cifras font-bold text-tinta">{T.torneo.puesto(reto.torneo.puesto, reto.torneo.total)}</span>}
          <span className="cifras">{T.torneo.puntos(formatearPuntosCompetitivo(reto.torneo.puntos))}</span>
          <span className="cifras">{T.torneo.dias(reto.torneo.dias, reto.torneo.diasMinimos)}</span>
          <span className="cifras">{T.torneo.setups(reto.torneo.setups, reto.torneo.setupsMinimos)}</span>
          <span>{T.torneo.cierra(fechaCierre(reto.torneo.cierra))}</span>
        </p>
      )}
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex flex-col">
          <span className="etiqueta">{T.fondeo.saldo}</span>
          <span className="cifras text-3xl leading-none font-semibold tracking-[-0.02em]">{formatearDolares(reto.saldo)}</span>
        </p>
        <p className="flex flex-col items-end">
          <span className="etiqueta">{T.fondeo.hoy}</span>
          <span className={cn("cifras text-sm font-bold", hoy > 0 ? "text-sube" : hoy < 0 ? "text-baja" : "text-gris")}>{formatearDolares(hoy, true)}</span>
        </p>
      </div>
      <div role="img" className="relative h-2 rounded-full bg-hundido" aria-label={etiqueta}>
        <div className="absolute inset-0 overflow-hidden rounded-full">   {/* recorta los tramos; las marcas sobresalen */}
          <div data-tramo="saldo" className="absolute inset-y-0 left-0 bg-acento transition-[width]" style={{ width: `${posicion(relleno)}%` }} />
          {previsto && (
            <>
              <div data-tramo="stop" className="absolute inset-y-0 bg-baja opacity-90 transition-[left,width]" style={tramo(relleno, reto.saldo)} />
              <div data-tramo="objetivo" className="absolute inset-y-0 bg-sube opacity-60 transition-[left,width]" style={tramo(reto.saldo, reto.saldo + previsto.objetivo)} />
            </>
          )}
        </div>
        <div className="absolute -inset-y-1 w-0.5 rounded bg-gris" style={{ left: `${posicion(reto.capital)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 rounded bg-baja" style={{ left: `${posicion(diario)}%` }} />
      </div>
      <div className="cifras flex justify-between gap-2 text-xs text-gris">
        <span>{formatearDolares(total)}</span>
        {!torneo && <span>{formatearDolares(objetivo)}</span>}
      </div>
    </header>
  );
}
