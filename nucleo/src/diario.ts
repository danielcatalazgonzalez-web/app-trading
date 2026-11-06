/**
 * Reglas del reto diario (spec del hito 6, §4 y §5): las fechas y el número del reto, la racha, las casillas y el texto
 * de la tarjeta, la elección determinista de los 5 setups de cada fecha y el próximo instante de un aviso en la zona
 * del usuario. Funciones puras: las usan la API, la tarea programada y las pruebas.
 */
import { crearAleatorio } from "./aleatorio";
import { type DecisionRevelada, aciertoDe, rMostrada } from "./progreso";

export const SETUPS_DIARIO = 5;
export const MEZCLA_DIARIO = { facil: 1, media: 3, dificil: 1 } as const;
export const PROFUNDIDAD_DIARIO = 10;          // cuántos de cada cola se miran
export const HORA_AVISO_DEFECTO = "09:00";
export const HORA_RECORDATORIO = "20:00";
export const MAX_AVISOS_DIA = 2;

export type Casilla = "acierto" | "fallo" | "duda";
export const EMOJI_CASILLA: Record<Casilla, string> = { acierto: "🟩", fallo: "🟥", duda: "⬜" };

export interface CandidatoDiario { setup: string; activo: string; momento: string; dificultad: "facil" | "media" | "dificil" }

const DIA_MS = 86_400_000;
const MENOS = "−";

const aDias = (fecha: string) => Date.UTC(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)) - 1, Number(fecha.slice(8, 10))) / DIA_MS;
const deDias = (dias: number) => new Date(dias * DIA_MS).toISOString().slice(0, 10);

/** «YYYY-MM-DD» más `n` días (negativo, hacia atrás). */
export function sumarDias(fecha: string, n: number): string {
  return deDias(aDias(fecha) + n);
}

/** La fecha UTC de un instante. */
export function fechaUtc(instante: number): string {
  return new Date(instante).toISOString().slice(0, 10);
}

/** Las fechas que acepta la API: ayer, hoy y mañana respecto a la fecha UTC (cubren todas las zonas). */
export function fechasValidas(ahora: number): [string, string, string] {
  const hoy = fechaUtc(ahora);
  return [sumarDias(hoy, -1), hoy, sumarDias(hoy, 1)];
}

/** «Reto #N»: días desde el primero más 1. */
export function numeroReto(fecha: string, inicio: string): number {
  return aDias(fecha) - aDias(inicio) + 1;
}

/**
 * Fechas seguidas con el reto completado. La actual termina hoy o ayer (si la última es anterior, 0); la máxima es la
 * más larga de todas. Las repetidas cuentan una vez.
 */
export function racha(fechas: readonly string[], hoy: string): { actual: number; maxima: number } {
  const dias = [...new Set(fechas.map(aDias))].sort((a, b) => a - b);
  let maxima = 0;
  let tramo = 0;
  for (let i = 0; i < dias.length; i++) {
    tramo = i > 0 && dias[i] === dias[i - 1] + 1 ? tramo + 1 : 1;
    maxima = Math.max(maxima, tramo);
  }
  const ultimo = dias.at(-1);
  const actual = ultimo !== undefined && ultimo >= aDias(hoy) - 1 ? tramo : 0;
  return { actual, maxima };
}

/** 🟩 si acertó (entró y ganó, o no entró y perdía), ⬜ si dudó y 🟥 si no. */
export function casillaDe(d: DecisionRevelada): Casilla {
  const acierto = aciertoDe(d);
  return acierto === null ? "duda" : acierto ? "acierto" : "fallo";
}

/** La suma de la R de la estrategia en los setups donde entró. */
export function rTotalDiario(ds: readonly DecisionRevelada[]): number {
  return ds.reduce((suma, d) => suma + (d.decision === "entraria" ? rMostrada(d) ?? 0 : 0), 0);
}

/** «+2,4 R» o «−0,8 R»: un decimal, coma y el signo menos de verdad (con espacio normal: va a otras apps). */
function rTarjeta(r: number): string {
  const texto = Math.abs(r).toFixed(1).replace(".", ",");
  return `${texto === "0,0" ? "" : r > 0 ? "+" : MENOS}${texto} R`;
}

/** «¿Tú entrarías? · Reto #123 🟩🟥🟩⬜🟩 +2,4 R» y el enlace: sin activos, fechas, direcciones ni precios. */
export function textoTarjeta(t: { numero: number; casillas: Casilla[]; rTotal: number; enlace: string }): string {
  return `¿Tú entrarías? · Reto #${t.numero} ${t.casillas.map((c) => EMOJI_CASILLA[c]).join("")} ${rTarjeta(t.rTotal)}\n${t.enlace}`;
}

/** Fisher-Yates con el generador dado. */
function barajar<T>(lista: readonly T[], azar: () => number): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Los 5 setups de una fecha (semilla: el número AAAAMMDD de la fecha), de 5 activos distintos y con 1 fácil, 3 medios
 * y 1 difícil. `colas`: los primeros libres de cada activo, en orden de momento. Con los activos barajados, en cada uno
 * se toma el primero de sus `PROFUNDIDAD_DIARIO` primeros cuya dificultad aún falte, y se queman los anteriores de su
 * cola (si se sirvieran después, el «antes» del elegido habría enseñado su futuro) y sus gemelos, los del mismo
 * momento (el «después» del elegido enseñaría el suyo); un activo que no encaja se salta sin quemar nada. null si no
 * se llega a la mezcla.
 */
export function elegirDiario(colas: Record<string, CandidatoDiario[]>, fecha: string): { setups: string[]; quemados: string[] } | null {
  const azar = crearAleatorio(Number(fecha.replaceAll("-", "")));
  const falta: Record<CandidatoDiario["dificultad"], number> = { ...MEZCLA_DIARIO };
  const elegidos: string[] = [];
  const quemados: string[] = [];
  for (const activo of barajar(Object.keys(colas).sort(), azar)) {
    if (elegidos.length === SETUPS_DIARIO) break;
    const cola = colas[activo].slice(0, PROFUNDIDAD_DIARIO);
    const i = cola.findIndex((c) => falta[c.dificultad] > 0);
    if (i < 0) continue;
    falta[cola[i].dificultad]--;
    elegidos.push(cola[i].setup);
    quemados.push(...cola.filter((c, j) => j !== i && c.momento <= cola[i].momento).map((c) => c.setup));
  }
  if (elegidos.length < SETUPS_DIARIO) return null;
  return { setups: barajar(elegidos, azar), quemados };
}

/** Si el navegador (o el Worker) conoce la zona IANA. */
export function zonaValida(zona: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

const formatos = new Map<string, Intl.DateTimeFormat>();
function partes(zona: string, instante: number): Record<string, number> {
  let f = formatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
                                            hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formatos.set(zona, f);
  }
  return Object.fromEntries(f.formatToParts(instante).filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
}

/** La fecha en la zona dada de un instante. */
export function fechaLocal(zona: string, instante: number): string {
  const p = partes(zona, instante);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Lo que va la hora local por delante de la UTC en ese instante, en ms. */
function desfase(zona: string, instante: number): number {
  const p = partes(zona, instante);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instante / 1000) * 1000;
}

/**
 * El instante UTC de una fecha y hora locales: se supone UTC y se corrige con el desfase de antes y el de después de un
 * cambio de hora. Si la hora no existe (el salto de primavera), justo después del salto, al este y al oeste de UTC
 * (auditoría del 2026-11-04, §6.4.3): el más tardío de los dos.
 */
function instanteLocal(zona: string, fecha: string, hora: string): number {
  const supuesto = aDias(fecha) * DIA_MS + (Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))) * 60_000;
  const primero = supuesto - desfase(zona, supuesto);
  const candidatos = [supuesto - desfase(zona, primero), primero];
  return candidatos.find((t) => t + desfase(zona, t) === supuesto) ?? Math.max(...candidatos);
}

/** El próximo instante, estrictamente después de `desde`, en que son las `hora` («HH:MM») en la zona. */
export function proximoInstante(zona: string, hora: string, desde: number): number {
  let fecha = fechaLocal(zona, desde);
  for (let i = 0; i < 3; i++, fecha = sumarDias(fecha, 1)) {
    const instante = instanteLocal(zona, fecha, hora);
    if (instante > desde) return instante;
  }
  return instanteLocal(zona, fecha, hora);
}
