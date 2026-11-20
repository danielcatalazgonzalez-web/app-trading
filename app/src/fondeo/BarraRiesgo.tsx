import { Minus, Plus } from "lucide-react";
import { motion } from "motion/react";
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatearDinero, formatearNumero } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { vibrar } from "../utilidades/movimiento";
import { etiquetaRiesgo, formatearDolares } from "./formato";
import { PASOS_RIESGO, avisoLimite, bajarRiesgo, indiceRiesgo, subirRiesgo } from "./riesgo";

const SALIDA = [0.22, 1, 0.36, 1] as const;

/**
 * Barra fija abajo del reto (spec del hito 7, fila del 2026-10-16): el riesgo libre, del 0,1 % al 10 % del saldo, con
 * sus $ («1 % · 104 $»), un deslizador con «−» y «+» por sus pasos, los lotes y el margen aproximado de la operación
 * (`posicion`, en $; null si el activo no tiene lote conocido) y «No entrar» / «Entrar con 1 %». Avisa en rojo si tocar
 * el stop acabaría el reto y en ámbar si el margen pasa del saldo (avisa, no bloquea: es aproximado). Teclas: ← y →
 * mueven el riesgo, Enter entra y N no entra. Sin conexión, todo desactivado. Como la del ejercicio: al decidir vibra un
 * poco, la elegida se queda encendida (`elegida`, mientras se envía) y lo demás se apaga, y al llegar la respuesta la
 * barra baja y desaparece (en la pantalla, con `AnimatePresence`). El riesgo lo lleva la pantalla (`riesgo`/`onRiesgo`):
 * con él se recalculan la tarjeta del setup y la barra del saldo.
 */
/** `sinAtajos`: el teclado no decide (p. ej., con un diálogo abierto encima); los botones siguen igual. */
export function BarraRiesgo({ reto, riesgo, onRiesgo, posicion, desactivada, sinAtajos = false, elegida = null, onDecidir, pasos = PASOS_RIESGO }: {
  reto: { saldo: number; saldoInicioDia: number; capital: number };   // en céntimos
  riesgo: number; onRiesgo: (riesgo: number) => void; posicion: { lotes: number; margen: number } | null;
  desactivada: boolean; sinAtajos?: boolean; elegida?: { riesgo: number | null } | null; onDecidir: (riesgo: number | null) => void;
  pasos?: readonly number[];   // los del torneo van del 0,25 % al 2 %
}) {
  const decidir = (r: number | null) => {
    if (elegida) return;
    vibrar(8);
    onDecidir(r);
  };
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (desactivada || sinAtajos || elegida || e.ctrlKey || e.metaKey || e.altKey) return;
      const destino = e.target as HTMLElement | null;
      if (destino?.closest?.("input, textarea, select, [contenteditable], [role=tablist]")) return;   // el deslizador y las pestañas, a lo suyo
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") onRiesgo(e.key === "ArrowRight" ? subirRiesgo(riesgo, pasos) : bajarRiesgo(riesgo, pasos));
      else if (e.repeat) return;
      else if (e.key === "Enter" && !destino?.closest?.("button, a")) decidir(riesgo);   // en un botón, Enter ya lo pulsa
      else if (e.key.toUpperCase() === "N") decidir(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  });

  // La barra fija es más alta que el hueco que deja el marco abajo para las barras (pb-36, 144 px, más el pb-4 de la
  // pantalla) y crece con los avisos: lo que sobresale se guarda al final de la página, con 8 px de aire, para que
  // siempre se pueda bajar hasta ver todo el gráfico encima de ella.
  const caja = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState(0);
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    setAlto(el.offsetHeight);
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(() => setAlto(el.offsetHeight));
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const enJuego = formatearDolares(Math.round((riesgo * reto.saldo) / 100));
  const texto = T.fondeo.enJuego(etiquetaRiesgo(riesgo), enJuego);
  const aviso = avisoLimite(reto, riesgo);
  const masQueElSaldo = !!posicion && posicion.margen * 100 > reto.saldo;
  const indice = indiceRiesgo(riesgo, pasos);
  const tono = (encendida: boolean) =>
    elegida === null ? { opacity: 1, scale: 1 } : encendida ? { opacity: 1, scale: 1.03 } : { opacity: 0.25, scale: 0.97 };
  const redondo = "flex size-10 shrink-0 items-center justify-center rounded-full border border-linea-fuerte bg-papel text-tinta hover:bg-hundido disabled:opacity-40";
  const boton = "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full border px-2 py-2.5 text-sm leading-tight font-bold transition-colors duration-160 disabled:opacity-50";
  return (
    <>
    <div aria-hidden="true" className="-mt-4 lg:hidden" style={{ height: Math.max(0, alto - 152) }} />   {/* -mt-4: sin el hueco del flex */}
    {/* fija abajo en el móvil; en pantallas anchas, en la columna de la derecha, al lado de la gráfica (JugarReto) */}
    <motion.div ref={caja} role="group" aria-label={T.ejercicio.decision} data-barra-abajo=""
      initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      exit={{ y: "100%", opacity: 0, transition: { duration: 0.2, delay: 0.08, ease: SALIDA } }}
      transition={{ duration: 0.36, ease: SALIDA }}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-papel/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:sticky lg:top-4 lg:col-start-2 lg:row-start-3 lg:rounded-2xl lg:border lg:p-4 lg:backdrop-blur-none">
      <div className="mx-auto flex max-w-3xl flex-col gap-2.5">
        {desactivada && <p role="status" className="text-center text-xs text-aviso">{T.fondeo.sinConexion}</p>}
        <motion.div animate={{ opacity: elegida === null ? 1 : 0.25 }} transition={{ duration: 0.16, ease: SALIDA }} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="riesgo-reto" className="etiqueta">{T.fondeo.riesgo}</label>
            <span className="cifras text-base font-bold">
              {etiquetaRiesgo(riesgo)} <span className="font-normal text-gris">· {enJuego}</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" aria-label={T.fondeo.bajarRiesgo} disabled={desactivada || indice === 0}
              onClick={() => onRiesgo(bajarRiesgo(riesgo, pasos))} className={redondo}>
              <Minus size={18} aria-hidden="true" />
            </button>
            <input id="riesgo-reto" type="range" min={0} max={pasos.length - 1} step={1} value={indice} disabled={desactivada}
              aria-valuetext={texto} onChange={(e) => onRiesgo(pasos[Number(e.target.value)])}
              className="deslizador min-w-0 flex-1"
              style={{ "--lleno": `${(indice / (pasos.length - 1)) * 100}%`, "--tono": aviso ? "var(--baja)" : "var(--tinta)" } as CSSProperties} />
            <button type="button" aria-label={T.fondeo.subirRiesgo} disabled={desactivada || indice === pasos.length - 1}
              onClick={() => onRiesgo(subirRiesgo(riesgo, pasos))} className={redondo}>
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>
          <div aria-live="polite" className="flex flex-col gap-1 text-center text-xs">
            {posicion && (
              <p className="text-gris">
                {T.fondeo.lotes(formatearNumero(posicion.lotes, 2, false))}
                <span className={cn(masQueElSaldo && "text-aviso")}>{T.fondeo.margen(formatearDinero(posicion.margen, "$", false), masQueElSaldo)}</span>
              </p>
            )}
            {aviso && <p className="text-baja">{T.fondeo.avisoLimite[aviso]}</p>}
          </div>
        </motion.div>
        <div className="grid grid-cols-2 gap-2">   {/* la regla de la decisión neutral: las dos pesan lo mismo */}
          <motion.button type="button" disabled={desactivada} onClick={() => decidir(null)}
            whileTap={{ scale: 0.95 }} animate={tono(elegida?.riesgo === null)} transition={{ duration: 0.16, ease: SALIDA }}
            className={`${boton} border-baja/50 bg-baja-suave text-baja hover:border-baja`}>
            <span className="text-center">{T.fondeo.noEntrar}</span>
            <kbd className="hidden font-texto text-[11px] font-normal md:block">N</kbd>
          </motion.button>
          <motion.button type="button" disabled={desactivada} onClick={() => decidir(riesgo)}
            whileTap={{ scale: 0.95 }} animate={tono(elegida !== null && elegida.riesgo !== null)} transition={{ duration: 0.16, ease: SALIDA }}
            className={`${boton} border-sube/50 bg-sube-suave text-sube hover:border-sube`}>
            <span>{T.fondeo.entrarCon(etiquetaRiesgo(riesgo))}</span>
            <kbd className="hidden font-texto text-[11px] font-normal md:block">Enter</kbd>
          </motion.button>
        </div>
      </div>
    </motion.div>
    </>
  );
}
