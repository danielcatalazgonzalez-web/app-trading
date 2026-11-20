import { motion } from "motion/react";
import { ToggleGroup } from "radix-ui";
import { Candado, IconoCandado } from "./Candado";

/** `bloqueada`: el motivo del candado (invitado); la opción se ve, pero pulsarla abre el registro. */
interface Opcion<V extends string> { valor: V; etiqueta: string; detalle?: string; bloqueada?: string }

/** Elegir una opción entre pocas. El fondo de la elegida se desliza (técnica de «Smooth Tab» de Kokonut UI, MIT). */
export function ControlSegmentado<V extends string>({ etiqueta, id, opciones, valor, onCambiar }: {
  etiqueta: string; id: string; opciones: Opcion<V>[]; valor: V; onCambiar: (v: V) => void;
}) {
  return (
    <ToggleGroup.Root type="single" value={valor} onValueChange={(v) => v && onCambiar(v as V)} aria-label={etiqueta}
      className="grid auto-cols-fr grid-flow-col rounded-xl bg-hundido p-1">
      {opciones.map((o) => {
        const item = (
          <ToggleGroup.Item key={o.valor} value={o.valor}
            className="relative rounded-lg px-3 py-2 text-sm font-bold text-gris transition-colors data-[state=on]:text-tinta">
            {valor === o.valor && (
              <motion.span layoutId={`segmento-${id}`} className="absolute inset-0 rounded-lg bg-papel shadow-pulgar"
                transition={{ type: "spring", bounce: 0.2, duration: 0.35 }} />
            )}
            <span className="relative flex flex-col items-center">
              <span className="flex items-center gap-1">{o.etiqueta}{o.bloqueada && <IconoCandado />}</span>
              {o.detalle && <span className="block text-xs font-normal text-gris">{o.detalle}</span>}
            </span>
          </ToggleGroup.Item>
        );
        return o.bloqueada ? <Candado key={o.valor} motivo={o.bloqueada}>{item}</Candado> : item;
      })}
    </ToggleGroup.Root>
  );
}
