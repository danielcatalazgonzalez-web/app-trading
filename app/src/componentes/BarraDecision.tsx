import { useEffect } from "react";
import type { Decision, Nivel } from "../api/tipos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

const OPCIONES: Record<Nivel, { decision: Decision; tecla: string; estilo: "no" | "duda" | "si" }[]> = {
  1: [{ decision: "no_entraria", tecla: "N", estilo: "no" }, { decision: "dudo", tecla: "D", estilo: "duda" }, { decision: "entraria", tecla: "S", estilo: "si" }],
  2: [{ decision: "venta", tecla: "V", estilo: "no" }, { decision: "no_operar", tecla: "N", estilo: "duda" }, { decision: "compra", tecla: "C", estilo: "si" }],
};
const ESTILOS = {
  no: "border-baja bg-papel text-baja hover:bg-baja-suave",
  duda: "border-linea bg-papel text-tinta hover:bg-hundido",
  si: "border-sube bg-sube text-sobre-color hover:brightness-105",
};

/** Barra fija abajo con las tres decisiones y sus atajos de teclado (como en el artefacto). */
export function BarraDecision({ nivel, onDecidir }: { nivel: Nivel; onDecidir: (d: Decision) => void }) {
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const opcion = OPCIONES[nivel].find((o) => o.tecla === e.key.toUpperCase());
      if (opcion) {
        e.preventDefault();
        onDecidir(opcion.decision);
      }
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [nivel, onDecidir]);

  return (
    <div role="group" aria-label={T.ejercicio.decision} data-barra-abajo=""
      className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-papel/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
      <div className="mx-auto grid max-w-3xl grid-cols-3 gap-2">
        {OPCIONES[nivel].map((o) => (
          <button key={o.decision} type="button" onClick={() => onDecidir(o.decision)}
            className={cn("flex flex-col items-center gap-0.5 rounded-xl border px-2 py-3 text-sm font-bold transition active:scale-[0.98]", ESTILOS[o.estilo])}>
            <span>{T.decisiones[o.decision]}</span>
            <kbd className="hidden font-texto text-[11px] font-normal opacity-70 md:block">{o.tecla}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}
