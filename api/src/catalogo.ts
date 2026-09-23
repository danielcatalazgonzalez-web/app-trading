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
  reserva: 0 | 1;
  azar: number;
}

/** Número pseudoaleatorio fijo (FNV-1a de 31 bits) para elegir setups al azar sin recorrer la tabla. */
export function azarDe(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) >>> 1;
}

export function filaDeCatalogo(activo: string, estilo: string, entrada: EntradaCatalogo, reserva: boolean): FilaSetup {
  const e = entrada.etiquetas;
  return {
    id: entrada.id, activo, estilo, estrategia: entrada.estrategia, direccion: entrada.direccion,
    tendencia: e.tendencia, volatilidad: e.volatilidad, sesion: e.sesion, dificultad: e.dificultad,
    indicadores: JSON.stringify(e.indicadores), reserva: reserva ? 1 : 0, azar: azarDe(entrada.id),
  };
}

export const SQL_INSERTAR_SETUP = `INSERT INTO setups
  (id, activo, estilo, estrategia, direccion, tendencia, volatilidad, sesion, dificultad, indicadores, reserva, azar)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO UPDATE SET activo = excluded.activo, estilo = excluded.estilo, estrategia = excluded.estrategia,
    direccion = excluded.direccion, tendencia = excluded.tendencia, volatilidad = excluded.volatilidad,
    sesion = excluded.sesion, dificultad = excluded.dificultad, indicadores = excluded.indicadores,
    reserva = excluded.reserva, azar = excluded.azar`;

export function valoresFila(f: FilaSetup): (string | number)[] {
  return [f.id, f.activo, f.estilo, f.estrategia, f.direccion, f.tendencia, f.volatilidad, f.sesion,
          f.dificultad, f.indicadores, f.reserva, f.azar];
}
