import type { ActivoResumen } from "@app/nucleo";
import { useState } from "react";
import { buscarActivos } from "../catalogo/filtros";
import { Chip } from "../componentes/Chip";
import { T } from "../textos";

/**
 * Activos agrupados por familia, con buscador y «toda la familia». Las familias sin activos no aparecen. Con `maximo`
 * (el reto de fondeo admite 3), al llegar a él los demás se desactivan y no hay «toda la familia».
 */
export function PanelActivos({ activos, elegidos, onCambiar, maximo }:
  { activos: ActivoResumen[]; elegidos: string[]; onCambiar: (ids: string[]) => void; maximo?: number }) {
  const [texto, setTexto] = useState("");
  const visibles = buscarActivos(activos, texto);
  const familias = [...new Set(visibles.map((a) => a.familia))];
  const alternar = (id: string) => onCambiar(elegidos.includes(id) ? elegidos.filter((x) => x !== id) : [...elegidos, id]);
  const lleno = maximo !== undefined && elegidos.length >= maximo;
  return (
    <div className="flex flex-col gap-4">
      <input type="search" aria-label={T.filtros.buscar} placeholder={T.filtros.buscarEjemplo} value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className="rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-sm text-tinta placeholder:text-gris" />
      {familias.length === 0 && <p className="text-sm text-gris">{T.filtros.sinResultados}</p>}
      {familias.map((familia) => {
        const ids = visibles.filter((a) => a.familia === familia).map((a) => a.id);
        const toda = ids.every((id) => elegidos.includes(id));
        const nombreFamilia = T.filtros.familias[familia] ?? familia;
        return (
          <section key={familia} className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{nombreFamilia}</h3>
              {maximo === undefined && <button type="button" aria-pressed={toda}
                onClick={() => onCambiar(toda ? elegidos.filter((id) => !ids.includes(id)) : [...new Set([...elegidos, ...ids])])}
                className={toda ? "text-xs font-bold text-sube" : "text-xs text-gris hover:text-tinta"}>
                {T.filtros.todaFamilia}{toda ? " ✓" : ""}
              </button>}
            </div>
            <div className="flex flex-wrap gap-2">
              {visibles.filter((a) => a.familia === familia).map((a) => (
                <Chip key={a.id} activo={elegidos.includes(a.id)} onClick={() => alternar(a.id)}
                  disabled={lleno && !elegidos.includes(a.id)}>{a.nombre}</Chip>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
