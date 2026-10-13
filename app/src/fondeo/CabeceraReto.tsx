import type { ReactNode } from "react";
import type { EstadoReto } from "../api/tipos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { formatearDolares } from "./formato";

/**
 * Arriba del reto (spec del hito 7, §9): «Día 7 de 22 · 3 de 5 hoy» con la acción de salir (como en el ejercicio),
 * el saldo, el resultado del día y una barra del límite total (−10 %) al objetivo (+10 %) con la marca del límite diario.
 */
export function CabeceraReto({ reto, accion }: { reto: EstadoReto; accion?: ReactNode }) {
  const objetivo = Math.round(reto.capital * 1.1);
  const total = Math.round(reto.capital * 0.9);
  const diario = Math.round(reto.saldoInicioDia * 0.95);
  const posicion = (v: number) => Math.min(100, Math.max(0, ((v - total) / (objetivo - total)) * 100));
  const hoy = reto.saldo - reto.saldoInicioDia;
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="cifras flex-1 text-xs text-gris">{T.fondeo.dia(reto.dia, reto.dias, reto.hoy, reto.hoyTotal)}</span>
        {accion}
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex flex-col">
          <span className="etiqueta">{T.fondeo.saldo}</span>
          <span className="cifras font-titular text-3xl leading-none">{formatearDolares(reto.saldo)}</span>
        </p>
        <p className="flex flex-col items-end">
          <span className="etiqueta">{T.fondeo.hoy}</span>
          <span className={cn("cifras text-sm font-bold", hoy > 0 ? "text-sube" : hoy < 0 ? "text-baja" : "text-gris")}>{formatearDolares(hoy, true)}</span>
        </p>
      </div>
      <div role="img" className="relative h-2 rounded-full bg-hundido"
        aria-label={T.fondeo.barra(formatearDolares(reto.saldo), formatearDolares(objetivo), formatearDolares(diario), formatearDolares(total))}>
        <div className="absolute inset-y-0 left-0 rounded-full bg-acento transition-[width]" style={{ width: `${posicion(reto.saldo)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 rounded bg-gris" style={{ left: `${posicion(reto.capital)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 rounded bg-baja" style={{ left: `${posicion(diario)}%` }} />
      </div>
      <div className="cifras flex justify-between gap-2 text-xs text-gris">
        <span>{formatearDolares(total)}</span>
        <span>{formatearDolares(objetivo)}</span>
      </div>
    </header>
  );
}
