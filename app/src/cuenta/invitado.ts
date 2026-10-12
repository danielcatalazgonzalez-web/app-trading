/** Límites del invitado en la app (spec del hito 5, §4). El servidor los impone igualmente. */
import type { FiltrosElegidos } from "../preferencias";

export const MAX_INVITADO = 20;
export const TAMANO_INVITADO = 10;   // juega en sesiones de 10 como mucho: dos tandas

export const quedanInvitado = (respondidos: number) => Math.max(0, MAX_INVITADO - respondidos);

/** Activo, estilo y dificultad con una opción como mucho (nunca «Difícil»); sin filtros avanzados ni indicadores. */
export function limitarFiltrosInvitado(f: FiltrosElegidos): FiltrosElegidos {
  return {
    activos: f.activos.slice(0, 1),
    estilos: f.estilos.slice(0, 1),
    dificultades: f.dificultades.filter((d) => d !== "dificil").slice(0, 1),
    indicadores: [], tendencias: [], volatilidades: [], sesiones: [],
  };
}

/** Con una sola opción por filtro, elegir otra sustituye a la anterior; quitar sigue funcionando igual. */
export function unaOpcion<V extends string>(nuevo: V[], viejo: V[]): V[] {
  const anadidas = nuevo.filter((v) => !viejo.includes(v));
  return anadidas.length ? [anadidas[anadidas.length - 1]] : nuevo.slice(0, 1);
}
