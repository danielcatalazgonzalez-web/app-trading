import { RIESGOS } from "@app/nucleo";
import { motion } from "motion/react";
import { useEffect } from "react";
import { T } from "../textos";
import { vibrar } from "../utilidades/movimiento";
import { etiquetaRiesgo, formatearDolares } from "./formato";

const TECLAS = ["1", "2", "3", "4"];
const SALIDA = [0.22, 1, 0.36, 1] as const;

/**
 * Barra fija abajo del reto (spec del hito 7, §9): «No entrar» y los cuatro riesgos en una sola fila, como la barra del
 * ejercicio; cada riesgo con los $ que arriesga del saldo actual. Teclas N, 1, 2, 3 y 4. Sin conexión, todo desactivado.
 * Como la del ejercicio: al decidir vibra un poco, la elegida se queda encendida (`elegida`, mientras se envía) y las
 * otras se apagan, y al llegar la respuesta la barra baja y desaparece (en la pantalla, con `AnimatePresence`).
 */
/** `sinAtajos`: el teclado no decide (p. ej., con un diálogo abierto encima); los botones siguen igual. */
export function BarraRiesgo({ saldo, desactivada, sinAtajos = false, elegida = null, onDecidir }: {
  saldo: number; desactivada: boolean; sinAtajos?: boolean; elegida?: { riesgo: number | null } | null; onDecidir: (riesgo: number | null) => void;
}) {
  const decidir = (riesgo: number | null) => {
    if (elegida) return;
    vibrar(8);
    onDecidir(riesgo);
  };
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (desactivada || sinAtajos || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const indice = TECLAS.indexOf(e.key);
      if (e.key.toUpperCase() === "N") decidir(null);
      else if (indice >= 0) decidir(RIESGOS[indice]);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  });

  const estado = (riesgo: number | null) =>
    elegida === null ? { opacity: 1, scale: 1 } : elegida.riesgo === riesgo ? { opacity: 1, scale: 1.03 } : { opacity: 0.25, scale: 0.97 };
  const boton = "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2.5 text-sm leading-tight font-bold disabled:opacity-50";
  return (
    <motion.div role="group" aria-label={T.ejercicio.decision} data-barra-abajo=""
      initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      exit={{ y: "100%", opacity: 0, transition: { duration: 0.2, delay: 0.08, ease: SALIDA } }}
      transition={{ duration: 0.36, ease: SALIDA }}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-papel/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {desactivada && <p role="status" className="text-center text-xs text-aviso">{T.fondeo.sinConexion}</p>}
        <div className="grid grid-cols-5 gap-2">
          <motion.button type="button" disabled={desactivada} onClick={() => decidir(null)}
            whileTap={{ scale: 0.95 }} animate={estado(null)} transition={{ duration: 0.16, ease: SALIDA }}
            className={`${boton} border-baja bg-papel text-baja hover:bg-baja-suave`}>
            <span className="text-center">{T.fondeo.noEntrar}</span>
            <kbd className="hidden font-texto text-[11px] font-normal opacity-70 md:block">N</kbd>
          </motion.button>
          {RIESGOS.map((riesgo, i) => (
            <motion.button key={riesgo} type="button" disabled={desactivada} onClick={() => decidir(riesgo)}
              whileTap={{ scale: 0.95 }} animate={estado(riesgo)} transition={{ duration: 0.16, ease: SALIDA }}
              className={`${boton} border-sube bg-sube text-sobre-color hover:brightness-105`}>
              <span>{etiquetaRiesgo(riesgo)}</span>
              <span className="cifras text-xs font-normal">{formatearDolares(Math.round((riesgo * saldo) / 100))}</span>
              <kbd className="hidden font-texto text-[11px] font-normal opacity-70 md:block">{TECLAS[i]}</kbd>
            </motion.button>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
