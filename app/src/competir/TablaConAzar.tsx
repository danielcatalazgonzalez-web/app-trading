import { Dices, Medal } from "lucide-react";
import { Link } from "react-router";
import type { PuestoMedalla } from "../api/tipos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { formatearRCompeticion } from "./formato";

/** Una fila de una clasificación con el azar: `nombre` ya resuelto («Cuenta borrada», «Invitado»…) y su perfil, si tiene. */
export interface FilaConAzar {
  puesto: number | null; nombre: string; perfil?: string | null; cifra: number; medalla?: PuestoMedalla | null; tu?: boolean; apagado?: boolean;
}

/**
 * La clasificación del torneo o de un duelo con el azar dentro (spec del hito 9, §9): el azar va en su sitio por cifra,
 * sin número de puesto y con su dado; las medallas, con su nombre accesible; tu fila, marcada.
 */
export function TablaConAzar({ filas, azar, etiqueta }: { filas: FilaConAzar[]; azar: number; etiqueta: string }) {
  const corte = filas.findIndex((f) => f.cifra < azar);   // el azar, delante del primero que no le llega
  const conAzar: (FilaConAzar | null)[] = corte === -1 ? [...filas, null] : [...filas.slice(0, corte), null, ...filas.slice(corte)];
  const clase = "flex items-center justify-between gap-3 px-4 py-3 text-sm";
  return (
    <ol aria-label={etiqueta} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
      {conAzar.map((f, i) => {
        if (f === null) {
          return (
            <li key="azar" className={cn(clase, "bg-hundido text-tinta-2")}>
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex w-8 shrink-0 justify-end"><Dices aria-hidden size={16} strokeWidth={1.5} /></span>
                <span className="italic">{T.competir.azar}</span>
              </span>
              <span className="cifras shrink-0">{formatearRCompeticion(azar)}</span>
            </li>
          );
        }
        const contenido = (
          <>
            <span className="flex min-w-0 items-center gap-3">
              <span className="cifras w-8 shrink-0 text-right text-gris">{f.puesto ?? ""}</span>
              <span className={cn("truncate font-bold", f.apagado && "font-normal italic text-gris")}>{f.nombre}</span>
              {f.medalla && <Medal role="img" aria-label={T.competir.medallas[f.medalla]} size={16} strokeWidth={1.75}
                className={cn("shrink-0", f.medalla === 1 ? "text-aviso" : f.medalla === 2 ? "text-gris" : "text-tinta-2")} />}
            </span>
            <span className="cifras shrink-0 font-bold">{formatearRCompeticion(f.cifra)}</span>
          </>
        );
        return (
          <li key={i} aria-current={f.tu ? "true" : undefined} className={cn(f.tu && "bg-hundido")}>
            {f.perfil ? <Link to={`/jugador/${encodeURIComponent(f.perfil)}`} className={cn(clase, "hover:bg-hundido")}>{contenido}</Link>
              : <div className={clase}>{contenido}</div>}
          </li>
        );
      })}
    </ol>
  );
}
