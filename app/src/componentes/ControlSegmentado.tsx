import { ToggleGroup } from "radix-ui";
import { Candado, IconoCandado } from "./Candado";

/** `bloqueada`: el motivo del candado (invitado); la opción se ve, pero pulsarla abre el registro. */
interface Opcion<V extends string> { valor: V; etiqueta: string; detalle?: string; bloqueada?: string }

/**
 * Elegir una opción entre pocas. El fondo de la elegida se desliza (técnica de «Smooth Tab» de Kokonut UI, MIT): una sola
 * pieza bajo las opciones, del ancho de una, que se mueve con una transición de CSS (sin motion: Entrenar va en el paquete
 * inicial). Las opciones miden lo mismo (auto-cols-fr), así que basta con su posición.
 */
export function ControlSegmentado<V extends string>({ etiqueta, opciones, valor, onCambiar }: {
  etiqueta: string; id: string; opciones: Opcion<V>[]; valor: V; onCambiar: (v: V) => void;
}) {
  const elegida = opciones.findIndex((o) => o.valor === valor);
  return (
    <ToggleGroup.Root type="single" value={valor} onValueChange={(v) => v && onCambiar(v as V)} aria-label={etiqueta}
      className="relative grid auto-cols-fr grid-flow-col rounded-xl bg-hundido p-1">
      {elegida >= 0 && (
        <span aria-hidden="true" data-fondo-segmento=""
          className="absolute inset-y-1 left-1 rounded-lg bg-papel shadow-pulgar transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)]"
          style={{ width: `calc((100% - 0.5rem) / ${opciones.length})`, transform: `translateX(${elegida * 100}%)` }} />
      )}
      {opciones.map((o) => {
        const item = (
          <ToggleGroup.Item key={o.valor} value={o.valor}
            className="relative rounded-lg px-3 py-2 text-sm font-bold text-gris transition-colors data-[state=on]:text-tinta">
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
