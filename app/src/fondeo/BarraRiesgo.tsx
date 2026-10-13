import { RIESGOS } from "@app/nucleo";
import { useEffect } from "react";
import { T } from "../textos";
import { etiquetaRiesgo, formatearDolares } from "./formato";

const TECLAS = ["1", "2", "3", "4"];

/**
 * Barra fija abajo del reto (spec del hito 7, §9): «No entrar» y los cuatro riesgos en una sola fila, como la barra del
 * ejercicio; cada riesgo con los $ que arriesga del saldo actual. Teclas N, 1, 2, 3 y 4. Sin conexión, todo desactivado.
 */
/** `sinAtajos`: el teclado no decide (p. ej., con un diálogo abierto encima); los botones siguen igual. */
export function BarraRiesgo({ saldo, desactivada, sinAtajos = false, onDecidir }:
  { saldo: number; desactivada: boolean; sinAtajos?: boolean; onDecidir: (riesgo: number | null) => void }) {
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (desactivada || sinAtajos || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const indice = TECLAS.indexOf(e.key);
      if (e.key.toUpperCase() === "N") onDecidir(null);
      else if (indice >= 0) onDecidir(RIESGOS[indice]);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [desactivada, sinAtajos, onDecidir]);

  const boton = "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2.5 text-sm leading-tight font-bold transition active:scale-[0.98] disabled:opacity-50";
  return (
    <div role="group" aria-label={T.ejercicio.decision} data-barra-abajo=""
      className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-papel/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {desactivada && <p role="status" className="text-center text-xs text-aviso">{T.fondeo.sinConexion}</p>}
        <div className="grid grid-cols-5 gap-2">
          <button type="button" disabled={desactivada} onClick={() => onDecidir(null)}
            className={`${boton} border-baja bg-papel text-baja hover:bg-baja-suave`}>
            <span className="text-center">{T.fondeo.noEntrar}</span>
            <kbd className="hidden font-texto text-[11px] font-normal opacity-70 md:block">N</kbd>
          </button>
          {RIESGOS.map((riesgo, i) => (
            <button key={riesgo} type="button" disabled={desactivada} onClick={() => onDecidir(riesgo)}
              className={`${boton} border-sube bg-sube text-sobre-color hover:brightness-105`}>
              <span>{etiquetaRiesgo(riesgo)}</span>
              <span className="cifras text-xs font-normal">{formatearDolares(Math.round((riesgo * saldo) / 100))}</span>
              <kbd className="hidden font-texto text-[11px] font-normal opacity-70 md:block">{TECLAS[i]}</kbd>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
