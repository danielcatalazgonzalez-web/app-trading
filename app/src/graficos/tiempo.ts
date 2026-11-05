import type { TickMarkType, UTCTimestamp } from "lightweight-charts";

/**
 * Los valores de TickMarkType de la librería (Time y TimeWithSeconds), sin cargarla: este fichero va en el paquete inicial
 * (DatosSetup) y la librería de gráficos, solo con las pantallas que pintan una (auditoría del 2026-11-04, §3.3.5).
 */
const MARCA_HORA = 3 as TickMarkType;
const MARCA_SEGUNDOS = 4 as TickMarkType;

/** Un lunes cualquiera: la librería necesita fechas, pero la app nunca las muestra (solo día de la semana y hora). */
const ANCLA = Date.UTC(2001, 0, 1) / 1000;
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const dos = (n: number) => String(n).padStart(2, "0");

/** Momento del setup en la semana ficticia (dia_semana: 0 = lunes, en UTC). */
export function momentoSetup(diaSemana: number, horaUtc: string): number {
  const [h, m] = horaUtc.split(":").map(Number);
  return ANCLA + diaSemana * 86_400 + h * 3600 + m * 60;
}

export function tiempoVela(momento: number, desfaseVela: number, desfaseMinutos: number): UTCTimestamp {
  return (momento + desfaseVela + desfaseMinutos * 60) as UTCTimestamp;
}

export function textoHora(t: number, conHora = true): string {
  const d = new Date(t * 1000);
  const dia = DIAS[d.getUTCDay()];
  return conHora ? `${dia} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}` : dia;
}

/** Marcas del eje de tiempo: nunca año, mes ni día del mes. */
export function marcaEje(t: number, tipo: TickMarkType): string {
  if (tipo === MARCA_HORA || tipo === MARCA_SEGUNDOS) {
    const d = new Date(t * 1000);
    return `${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}`;
  }
  return textoHora(t, false);
}

/**
 * Minutos que hay que sumar a UTC en esa zona ahora mismo («dispositivo»: la del navegador). Como la fecha real está
 * oculta, se usa la diferencia de hoy: en semanas de cambio de hora puede salir una hora desplazada (spec §6.2).
 */
export function desfaseMinutos(zona: string, ahora = new Date()): number {
  if (zona === "dispositivo") return -ahora.getTimezoneOffset();
  const partes = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(ahora).map((p) => [p.type, p.value]));
  const local = Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), Number(partes.hour), Number(partes.minute));
  return Math.round((local - Math.floor(ahora.getTime() / 60_000) * 60_000) / 60_000);
}
