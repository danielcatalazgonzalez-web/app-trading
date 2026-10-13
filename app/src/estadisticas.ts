import { vistaResultado } from "./resultado";
import type { SesionGuardada } from "./sesion/tipos";

export interface Estadisticas {
  decisiones: number;
  operaciones: number;
  rTotal: number;
  rMedia: number | null;
  eurosTotal: number | null;        // lo operado con 1 lote en cada setup; null si alguna operación no trae sus euros
  descartadasGanadoras: number;     // nivel 1: descartó y el setup ganaba
  descartadasPerdedoras: number;
  pendientes: number;
}

export function estadisticas(s: SesionGuardada): Estadisticas {
  const e: Estadisticas = { decisiones: 0, operaciones: 0, rTotal: 0, rMedia: null, eurosTotal: 0, descartadasGanadoras: 0, descartadasPerdedoras: 0, pendientes: 0 };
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
      const euros = respuesta.eurosPorR;
      e.eurosTotal = e.eurosTotal === null || euros == null ? null : e.eurosTotal + v.r * euros;
    } else if (s.nivel === 1) {
      if (v.r > 0) e.descartadasGanadoras++;
      else if (v.r < 0) e.descartadasPerdedoras++;
    }
  }
  e.rTotal = Math.round(e.rTotal * 1e6) / 1e6;
  e.rMedia = e.operaciones ? e.rTotal / e.operaciones : null;
  return e;
}
