/** Filtros de una sesión y resumen público del catálogo (recuentos sin ids ni resultados) para la app. */
import { ESTRATEGIAS } from "./estrategias";
import type { EntradaCatalogo } from "./tipos";

export const ESTILOS = ["intradia", "swing"] as const;
export const DIFICULTADES = ["facil", "media", "dificil"] as const;
export const TENDENCIAS = ["alcista", "bajista", "rango"] as const;
export const VOLATILIDADES = ["baja", "normal", "alta"] as const;
export const SESIONES = ["asia", "londres", "nueva_york", "cierre"] as const;

export interface FiltrosSesion {
  activos?: string[];
  estilos?: string[];
  estrategias?: string[];
  dificultades?: string[];
  tendencias?: string[];
  volatilidades?: string[];
  sesiones?: string[];
}

export interface ActivoResumen {
  id: string;
  nombre: string;
  familia: string;
  unidad: string;
  alias?: string[];   // otras formas de buscarlo («us500», «crudo»…); los resúmenes antiguos no lo traen
}

export interface ResumenCatalogo {
  v: 1;
  activos: ActivoResumen[];
  estrategias: string[];
  total: number;
  /** [activo, estilo, estrategia, dificultad, tendencia, volatilidad, sesión, número de setups]: posiciones en las listas. */
  combinaciones: number[][];
}

function posicion(lista: readonly string[], valor: string): number {
  const i = lista.indexOf(valor);
  if (i < 0) throw new Error(`Valor desconocido en el catálogo: ${valor}`);
  return i;
}

export function construirResumen(catalogos: { activo: string; estilo: string; setups: EntradaCatalogo[] }[],
                                 activos: ActivoResumen[], reservados: ReadonlySet<string> = new Set()): ResumenCatalogo {
  const ids = activos.map((a) => a.id);
  const estrategias = Object.keys(ESTRATEGIAS);
  const cuentas = new Map<string, number>();
  let total = 0;
  for (const c of catalogos) {
    for (const s of c.setups) {
      if (reservados.has(s.id)) continue;   // los de la reserva del reto diario y del torneo semanal no salen en Entrenar
      const e = s.etiquetas;
      const clave = [posicion(ids, c.activo), posicion(ESTILOS, c.estilo), posicion(estrategias, s.estrategia),
                     posicion(DIFICULTADES, e.dificultad), posicion(TENDENCIAS, e.tendencia),
                     posicion(VOLATILIDADES, e.volatilidad), posicion(SESIONES, e.sesion)].join(",");
      cuentas.set(clave, (cuentas.get(clave) ?? 0) + 1);
      total++;
    }
  }
  const combinaciones = [...cuentas].map(([clave, n]) => [...clave.split(",").map(Number), n]);
  combinaciones.sort((a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  });
  return { v: 1, activos, estrategias, total, combinaciones };
}

/** Cuántos setups (sin la reserva) cumplen los filtros; una lista vacía o ausente no filtra. */
export function contarSetups(resumen: ResumenCatalogo, filtros: FiltrosSesion): number {
  const listas: [readonly string[], string[] | undefined][] = [
    [resumen.activos.map((a) => a.id), filtros.activos], [ESTILOS, filtros.estilos],
    [resumen.estrategias, filtros.estrategias], [DIFICULTADES, filtros.dificultades], [TENDENCIAS, filtros.tendencias],
    [VOLATILIDADES, filtros.volatilidades], [SESIONES, filtros.sesiones],
  ];
  let suma = 0;
  for (const combinacion of resumen.combinaciones) {
    const pasa = listas.every(([lista, elegidos], i) => !elegidos?.length || elegidos.includes(lista[combinacion[i]]));
    if (pasa) suma += combinacion[7];
  }
  return suma;
}
