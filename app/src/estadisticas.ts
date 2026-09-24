import { vistaResultado } from "./resultado";
import type { SesionGuardada } from "./sesion/tipos";

export interface Estadisticas {
  decisiones: number;
  operaciones: number;
  rTotal: number;
  rMedia: number | null;
  descartadasGanadoras: number;     // nivel 1: descartó y el setup ganaba
  descartadasPerdedoras: number;
  pendientes: number;
}

export function estadisticas(s: SesionGuardada): Estadisticas {
  const e: Estadisticas = { decisiones: 0, operaciones: 0, rTotal: 0, rMedia: null, descartadasGanadoras: 0, descartadasPerdedoras: 0, pendientes: 0 };
  for (const respuesta of Object.values(s.respuestas)) {
    if (respuesta.estado === "fallida") continue;
    e.decisiones++;
    if (respuesta.estado === "pendiente" || !respuesta.resultado) {
      e.pendientes++;
      continue;
    }
    const v = vistaResultado(s.nivel, respuesta.decision, respuesta.resultado);
    if (v.operado) {
      e.operaciones++;
      e.rTotal += v.r;
    } else if (s.nivel === 1) {
      if (v.r > 0) e.descartadasGanadoras++;
      else if (v.r < 0) e.descartadasPerdedoras++;
    }
  }
  e.rTotal = Math.round(e.rTotal * 1e6) / 1e6;
  e.rMedia = e.operaciones ? e.rTotal / e.operaciones : null;
  return e;
}
