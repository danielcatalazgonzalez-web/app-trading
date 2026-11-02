import { Award } from "lucide-react";
import type { Insignia } from "../api/tipos";
import { T } from "../textos";
import { nombreDivision, nombreTemporada } from "./formato";

/** Las insignias de las temporadas pasadas (spec del hito 9, §5.3): el rango más alto de cada una, o Leyenda. Sin ninguna, nada. */
export function Insignias({ insignias, etiqueta = T.rangos.insignias }: { insignias: Insignia[]; etiqueta?: string }) {
  if (insignias.length === 0) return null;
  const id = `insignias-${etiqueta.replace(/\s+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="etiqueta">{etiqueta}</h2>
      <ol aria-labelledby={id} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
        {insignias.map((i) => (
          <li key={i.temporada} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="flex items-center gap-2 text-tinta-2">
              <Award aria-hidden size={16} strokeWidth={1.5} className="text-tinta" />
              {T.rangos.insignia(nombreTemporada(i.temporada))}
            </span>
            <span className="font-bold">{i.leyenda ? T.rangos.leyenda : nombreDivision(i.rango, i.division)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
