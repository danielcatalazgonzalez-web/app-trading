import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { Decision, Nivel } from "../api/tipos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { vibrar } from "../utilidades/movimiento";

const OPCIONES: Record<Nivel, { decision: Decision; tecla: string; estilo: "no" | "duda" | "si" }[]> = {
  1: [{ decision: "no_entraria", tecla: "N", estilo: "no" }, { decision: "dudo", tecla: "D", estilo: "duda" }, { decision: "entraria", tecla: "S", estilo: "si" }],
  2: [{ decision: "venta", tecla: "V", estilo: "no" }, { decision: "no_operar", tecla: "N", estilo: "duda" }, { decision: "compra", tecla: "C", estilo: "si" }],
};
/** La regla de la decisión neutral (DESIGN.md): las tres pesan lo mismo; el color solo dice el sentido. */
const ESTILOS = {
  no: "border-baja/50 bg-baja-suave text-baja hover:border-baja",
  duda: "border-linea-fuerte bg-papel text-tinta hover:border-tinta",
  si: "border-sube/50 bg-sube-suave text-sube hover:border-sube",
};
const SALIDA = [0.22, 1, 0.36, 1] as const;

/**
 * Barra fija abajo con las tres decisiones y sus atajos de teclado. Al decidir: un toque de vibración, la elegida se
 * queda encendida mientras las otras se apagan, y la barra baja y desaparece (en la pantalla, con `AnimatePresence`).
 */
/** `animada={false}` (el examen: sin resultado entre setups, la barra del siguiente sale enseguida): sin entrar ni salir. */
/** `desactivada`: sin conexión (el reto diario se juega contra el servidor): ni botones ni teclas, y «Sin conexión». */
export function BarraDecision({ nivel, animada = true, desactivada = false, onDecidir }: {
  nivel: Nivel; animada?: boolean; desactivada?: boolean; onDecidir: (d: Decision) => void;
}) {
  const [elegida, setElegida] = useState<Decision | null>(null);
  const decidir = (d: Decision) => {
    if (elegida || desactivada) return;
    setElegida(d);
    vibrar(8);
    onDecidir(d);
  };

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const opcion = OPCIONES[nivel].find((o) => o.tecla === e.key.toUpperCase());
      if (opcion) {
        e.preventDefault();
        decidir(opcion.decision);
      }
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  });

  return (
    <motion.div role="group" aria-label={T.ejercicio.decision} data-barra-abajo=""
      initial={animada ? { y: 24, opacity: 0 } : false} animate={{ y: 0, opacity: 1 }}
      exit={animada ? { y: "100%", opacity: 0, transition: { duration: 0.2, delay: 0.08, ease: SALIDA } } : undefined}
      transition={{ duration: 0.36, ease: SALIDA }}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-papel/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
      {desactivada && <p role="status" className="mx-auto mb-2 max-w-3xl text-center text-xs text-aviso">{T.fondeo.sinConexion}</p>}
      <div className="mx-auto grid max-w-3xl grid-cols-3 gap-2">
        {OPCIONES[nivel].map((o) => (
          <motion.button key={o.decision} type="button" disabled={desactivada} onClick={() => decidir(o.decision)}
            whileTap={{ scale: 0.95 }}
            animate={elegida === null ? { opacity: 1, scale: 1 } : elegida === o.decision ? { opacity: 1, scale: 1.03 } : { opacity: 0.25, scale: 0.97 }}
            transition={{ duration: 0.16, ease: SALIDA }}
            className={cn("flex flex-col items-center gap-0.5 rounded-full border px-2 py-3 text-sm font-bold transition-colors duration-160 disabled:opacity-50", ESTILOS[o.estilo])}>
            <span>{T.decisiones[o.decision]}</span>
            <kbd className="hidden font-texto text-[11px] font-normal md:block">{o.tecla}</kbd>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}
