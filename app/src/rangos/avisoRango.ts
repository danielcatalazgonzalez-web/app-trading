import { useEffect, useRef } from "react";
import type { CambioPuntuacion, VistaRango } from "../api/tipos";
import { useAvisar } from "../componentes/Avisos";
import { vibrar } from "../utilidades/movimiento";
import { nombreDivision } from "./formato";
import { T } from "../textos";

const ORDEN = ["principiante", "intermedio", "avanzado", "experto", "maestro"] as const;
/** De 0 (Principiante III) a 14 (Maestro I): para saber si se subió o se bajó. */
const escalon = (v: VistaRango) => ORDEN.indexOf(v.rango) * 3 + (3 - v.division);

/**
 * El aviso al cambiar de división o de rango (spec del hito 8, §4.6): de celebración al subir (con la vibración de la
 * revelación) y sobrio al bajar; nada si no cambia o mientras calibra (al acabar la calibración, el rango aparece).
 */
export function avisarCambioRango(c: CambioPuntuacion, avisar: (texto: string, tono?: "neutro" | "exito" | "aviso") => void, conVibracion = true): void {
  if (c.despues.calibrando !== null) return;
  const nombre = nombreDivision(c.despues.rango, c.despues.division);
  if (c.antes.calibrando !== null || escalon(c.despues) > escalon(c.antes)) {
    avisar(T.rangos.sube(nombre), "exito");
    if (conVibracion) vibrar([20, 60, 20]);
  } else if (escalon(c.despues) < escalon(c.antes)) {
    avisar(T.rangos.baja(nombre), "neutro");
  }
}

/** Avisa una sola vez por `clave` (el setup) cuando se revela su resultado. */
export function useAvisoRango(clave: string | null, cambio: CambioPuntuacion | undefined | null, revelado: boolean): void {
  const avisar = useAvisar();
  const hechos = useRef(new Set<string>());
  useEffect(() => {
    if (!clave || !cambio || !revelado || hechos.current.has(clave)) return;
    hechos.current.add(clave);
    avisarCambioRango(cambio, avisar);
  }, [clave, cambio, revelado, avisar]);
}
