import type { JugadorDuelo } from "../api/tipos";
import { UNIDAD, formatearNumero } from "../graficos/formato";
import { T } from "../textos";

/**
 * El nombre de alguien en un duelo: su apodo, «Invitado» o «Jugador»; sin nadie (cuenta borrada), «Cuenta borrada».
 * Aquí y no en PaginaDuelo: la tarjeta de Inicio lo usa, y si lo importara de allí la página entera iría en el paquete inicial.
 */
export const nombreJugador = (j: JugadorDuelo | null): string => (j ? j.apodo ?? (j.invitado ? T.duelo.invitado : T.duelo.jugador) : T.rankings.cuentaBorrada);

/** Las R del torneo y de los duelos: con signo y un decimal, «+6,4 R». */
export const formatearRCompeticion = (r: number) => `${formatearNumero(r, 1)}${UNIDAD}R`;

/** Una diferencia de R sin signo: «5,8 R». */
export const formatearDiferenciaR = (r: number) => `${formatearNumero(r, 1, false)}${UNIDAD}R`;

/** Lo que queda hasta un instante, en grueso: «2 d 4 h», «5 h 12 min» o «12 min». */
export function formatearQueda(hasta: string, ahora = Date.now()): string {
  const minutos = Math.max(0, Math.floor((Date.parse(hasta) - ahora) / 60_000));
  const d = Math.floor(minutos / 1440);
  const h = Math.floor((minutos % 1440) / 60);
  const m = minutos % 60;
  return d > 0 ? `${d} d ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/** Lo que queda en horas, para plazos cortos como el de un duelo: «31 h» o «12 min». */
export function formatearHoras(hasta: string, ahora = Date.now()): string {
  const minutos = Math.max(0, Math.floor((Date.parse(hasta) - ahora) / 60_000));
  return minutos >= 60 ? `${Math.floor(minutos / 60)} h` : `${minutos} min`;
}

/** «2026-11-02» → «semana del 2 nov». */
export const nombreSemana = (semana: string) =>
  `semana del ${new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${semana}T00:00:00Z`)).replace(".", "")}`;

/** El último minuto de un plazo en tu hora: «dom 23:59». */
export const ultimoMinuto = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(Date.parse(iso) - 60_000)).replace(".", "").replace(",", "");

/** Una parte de un total, en % entero: «50 %». */
export const porcentaje = (parte: number, total: number) => `${total ? Math.round((parte / total) * 100) : 0}${UNIDAD}%`;
