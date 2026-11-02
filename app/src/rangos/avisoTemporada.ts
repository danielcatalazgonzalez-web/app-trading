import { periodoAnterior } from "@app/nucleo";
import type { RangoYo } from "../api/tipos";
import { T } from "../textos";
import { nombreDivision, nombreRango, nombreTemporada } from "./formato";

/** La última temporada que se vio en este dispositivo (spec del hito 9, §5.6). */
export const CLAVE_TEMPORADA = "temporada-vista";

interface AlmacenTexto { getItem(clave: string): string | null; setItem(clave: string, valor: string): void }

/**
 * El aviso sobrio de la primera visita tras el reinicio: «Nueva temporada: empiezas en Avanzado I», con la insignia de la
 * temporada anterior si la ganó. Una sola vez por temporada y dispositivo; la primera vez que se abre la app solo se
 * apunta, y calibrando no hay rango que contar. Sin almacenamiento, sin aviso.
 */
export function avisarNuevaTemporada(r: RangoYo, avisar: (texto: string, tono?: "neutro") => void, almacen?: AlmacenTexto): void {
  try {
    const a = almacen ?? localStorage;
    const vista = a.getItem(CLAVE_TEMPORADA);
    if (vista === r.temporada.clave) return;
    a.setItem(CLAVE_TEMPORADA, r.temporada.clave);
    if (vista === null || r.calibrando !== null) return;
    const anterior = periodoAnterior("temporada", r.temporada.clave);
    const insignia = r.insignias[0]?.temporada === anterior ? r.insignias[0] : null;
    const deInsignia = insignia
      ? T.rangos.nuevaInsignia(nombreTemporada(anterior), insignia.leyenda ? T.rangos.leyenda : nombreDivision(insignia.rango, insignia.division))
      : "";
    avisar(T.rangos.nuevaTemporada(nombreRango(r)) + deInsignia, "neutro");
  } catch {
    // sin almacenamiento no se sabe si ya se vio: mejor no avisar cada vez
  }
}
