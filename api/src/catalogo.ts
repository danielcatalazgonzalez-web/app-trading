/** Filas de la tabla setups. Sin imports de ejecución: también lo usa el cargador en Node. */
import type { EntradaCatalogo } from "@app/nucleo";

export interface FilaSetup {
  id: string;
  activo: string;
  estilo: string;
  estrategia: string;
  direccion: string;
  tendencia: string;
  volatilidad: string;
  sesion: string;
  dificultad: string;
  indicadores: string;   // JSON
  reserva: 0 | 1 | 2;   // 0 público, 1 examen y Competitivo (RESERVA_COMPETICION), 2 reto diario y torneo semanal
  azar: number;
  momento: string | null;   // privados (reto de fondeo): nunca salen de la API
  cierre: number | null;
}

/**
 * El grupo del que salen el examen y el Competitivo: los setups más recientes de cada activo, que Entrenar, el reto libre y
 * los duelos no sirven nunca. Si no, con una segunda cuenta se busca en Entrenar el mismo setup (activo, estrategia y
 * etiquetas están a la vista y son justo sus filtros) y se ve cómo acaba antes de jugarlo (decisión del autor del 2026-11-11).
 */
export const RESERVA_COMPETICION = 1;

/** Número pseudoaleatorio fijo (FNV-1a de 31 bits) para elegir setups al azar sin recorrer la tabla. */
export function azarDe(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) >>> 1;
}

/** `tiempo`: [momento, cierre] de `privado/tiempos.json`; sin él, el setup no entra en ningún reto. */
export function filaDeCatalogo(activo: string, estilo: string, entrada: EntradaCatalogo, reserva: boolean,
                               tiempo?: [string, number]): FilaSetup {
  const e = entrada.etiquetas;
  return {
    id: entrada.id, activo, estilo, estrategia: entrada.estrategia, direccion: entrada.direccion,
    tendencia: e.tendencia, volatilidad: e.volatilidad, sesion: e.sesion, dificultad: e.dificultad,
    indicadores: JSON.stringify(e.indicadores), reserva: reserva ? 1 : 0, azar: azarDe(entrada.id),
    momento: tiempo?.[0] ?? null, cierre: tiempo?.[1] ?? null,
  };
}

export const SQL_INSERTAR_SETUP = `INSERT INTO setups
  (id, activo, estilo, estrategia, direccion, tendencia, volatilidad, sesion, dificultad, indicadores, reserva, azar, momento, cierre)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO UPDATE SET activo = excluded.activo, estilo = excluded.estilo, estrategia = excluded.estrategia,
    direccion = excluded.direccion, tendencia = excluded.tendencia, volatilidad = excluded.volatilidad,
    sesion = excluded.sesion, dificultad = excluded.dificultad, indicadores = excluded.indicadores,
    reserva = excluded.reserva, azar = excluded.azar, momento = excluded.momento, cierre = excluded.cierre`;

export function valoresFila(f: FilaSetup): (string | number | null)[] {
  return [f.id, f.activo, f.estilo, f.estrategia, f.direccion, f.tendencia, f.volatilidad, f.sesion,
          f.dificultad, f.indicadores, f.reserva, f.azar, f.momento, f.cierre];
}
