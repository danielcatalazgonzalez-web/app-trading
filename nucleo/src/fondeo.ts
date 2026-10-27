/**
 * Reglas del reto de fondeo (spec del hito 7, §4 y §5): el saldo en céntimos con cada decisión, los límites y el
 * objetivo, la lista de setups del mes y el recorte del «después». Funciones puras: las usan la API y las pruebas.
 */
import { crearAleatorio } from "./aleatorio";
import type { RevisionExamen } from "./progreso";
import type { Temporalidad, Vela } from "./tipos";

export const CAPITALES = [10_000, 25_000, 50_000, 100_000, 200_000] as const;   // $
export const RIESGO_MIN = 0.1;                                                  // % del saldo
export const RIESGO_MAX = 10;
export const MIN_SETUPS_RETO = 20;
export const MAX_POR_DIA_RETO = 5;
export const DIAS_VENTANA = 30;
export const CANDIDATOS_RETO = 12;
export const DIAS_INACTIVIDAD = 30;

/**
 * El competitivo, el torneo de fondeo (spec del hito 8, §8 y §17): las mismas condiciones para todos. Setups difíciles
 * al azar de todos los activos y estilos; para clasificar al cerrar la temporada, 50 setups jugados en 10 días operados.
 */
export const RIESGO_MIN_TORNEO = 0.25;
export const RIESGO_MAX_TORNEO = 2;
export const CAPITAL_TORNEO = 100_000;                                         // $
export const LISTA_TORNEO = 500;                                               // setups de la cuenta, como mucho
export const SETUPS_MINIMOS_TORNEO = 50;
export const DIAS_MINIMOS_TORNEO = 10;

export type ModoReto = "libre" | "torneo";

export type MotivoFinal = "superado" | "limite_total" | "limite_diario" | "fin_mes" | "abandonado" | "fin_temporada";

/**
 * El riesgo de una operación del reto (cambio del 2026-10-16): libre del 0,1 % al 10 % del saldo, en pasos de 0,05 %.
 * Admite el error de coma flotante de las sumas (0,1 + 0,05); quien lo guarde, que lo redondee a centésimas. En el torneo,
 * del 0,25 % al 2 %.
 */
export function riesgoValido(riesgo: number, modo: ModoReto = "libre"): boolean {
  const [min, max] = modo === "torneo" ? [RIESGO_MIN_TORNEO, RIESGO_MAX_TORNEO] : [RIESGO_MIN, RIESGO_MAX];
  if (!Number.isFinite(riesgo) || riesgo < min - 1e-9 || riesgo > max + 1e-9) return false;
  return Math.abs(riesgo * 20 - Math.round(riesgo * 20)) < 1e-6;
}

/** Importes en céntimos; `dia` es el día UTC ("YYYY-MM-DD") del último setup jugado. */
export interface EstadoFondeo { capital: number; saldo: number; saldoDia: number; dia: string | null; respondidos: number }
/** Una decisión: `riesgo` en % del saldo (null = no entrar), la R de la estrategia y el día UTC del setup. */
export interface PasoReto { riesgo: number | null; r: number; dia: string }
/** Un setup que puede entrar en la lista: `momento` en ISO UTC y `cierre` en minutos hasta que se resuelve. */
export interface CandidatoReto { id: string; activo: string; momento: string; cierre: number }

export type FilaRevisionFondeo = RevisionExamen["setups"][number] & { riesgo: number | null; cambio: number };
export interface RevisionFondeo extends Omit<RevisionExamen, "setups"> { setups: FilaRevisionFondeo[] }

const DIA_MS = 86_400_000;
const DURACION: Record<Temporalidad, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 };

/** Redondeo al céntimo igual para ganancias y pérdidas (2.500,5 → 2.501 y −2.500,5 → −2.501). */
const redondeoSimetrico = (x: number) => Math.sign(x) * Math.round(Math.abs(x));
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

export function estadoInicial(capitalDolares: number): EstadoFondeo {
  const capital = capitalDolares * 100;
  return { capital, saldo: capital, saldoDia: capital, dia: null, respondidos: 0 };
}

/**
 * Aplica una decisión: primero el cambio de día (el saldo al empezar el día pasa a ser el actual), después el
 * resultado y, por último, las comprobaciones en orden: límite total, límite diario y objetivo (el torneo no tiene).
 */
export function aplicarDecision(e: EstadoFondeo, p: PasoReto, conObjetivo = true):
    { estado: EstadoFondeo; cambio: number; final: MotivoFinal | null } {
  const saldoDia = e.dia !== null && p.dia > e.dia ? e.saldo : e.saldoDia;
  const cambio = p.riesgo === null ? 0 : redondeoSimetrico((p.r * p.riesgo * e.saldo) / 100);
  const estado: EstadoFondeo = { capital: e.capital, saldo: e.saldo + cambio, saldoDia, dia: p.dia, respondidos: e.respondidos + 1 };
  const final: MotivoFinal | null =
    estado.saldo * 10 <= estado.capital * 9 ? "limite_total"
    : estado.saldo * 20 <= saldoDia * 19 ? "limite_diario"
    : conObjetivo && estado.saldo * 10 >= estado.capital * 11 ? "superado"
    : null;
  return { estado, cambio, final };
}

/** Repite las decisiones desde el capital; se para en el primer final. Da lo mismo cada vez: no hace falta guardarlo. */
export function repetirReto(capitalDolares: number, pasos: PasoReto[], conObjetivo = true):
    { estado: EstadoFondeo; cambios: number[]; curva: number[]; final: MotivoFinal | null } {
  let estado = estadoInicial(capitalDolares);
  const cambios: number[] = [];
  const curva: number[] = [];
  for (const p of pasos) {
    const paso = aplicarDecision(estado, p, conObjetivo);
    estado = paso.estado;
    cambios.push(paso.cambio);
    curva.push(estado.saldo);
    if (paso.final) return { estado, cambios, curva, final: paso.final };
  }
  return { estado, cambios, curva, final: null };
}

export function pctFinal(saldo: number, capital: number): number {
  return Math.round((saldo / capital - 1) * 10_000) / 100;
}

/** `n` inicios al azar entre la primera fecha y la última menos `dias` (30); si no hay más de `dias`, solo la primera. */
export function iniciosVentanas(primera: string, ultima: string, n: number, azar: () => number, dias = DIAS_VENTANA): string[] {
  const desde = Date.parse(primera);
  const limite = Date.parse(ultima) - dias * DIA_MS;
  if (limite <= desde) return [iso(desde)];
  return Array.from({ length: n }, () => iso(desde + Math.floor(azar() * (limite - desde))));
}

/**
 * La lista del reto en una ventana (§5): por orden de `momento`, sin los vistos, sin solapes del mismo activo (uno
 * entra solo si empieza cuando ya se cerró el anterior que se quedó) y como mucho 5 por día UTC, sin cambiar el orden.
 */
export function construirListaReto(candidatos: CandidatoReto[], vistos: ReadonlySet<string>, semilla: number): CandidatoReto[] {
  const ordenados = [...candidatos].sort((a, b) => (a.momento < b.momento ? -1 : a.momento > b.momento ? 1 : a.id < b.id ? -1 : 1));
  const finDe = new Map<string, number>();
  const sinSolapes: CandidatoReto[] = [];
  for (const s of ordenados) {
    if (vistos.has(s.id)) continue;
    const inicio = Date.parse(s.momento);
    if (inicio < (finDe.get(s.activo) ?? -Infinity)) continue;
    finDe.set(s.activo, inicio + s.cierre * 60_000);
    sinSolapes.push(s);
  }
  const azar = crearAleatorio(semilla);
  const lista: CandidatoReto[] = [];
  for (let i = 0; i < sinSolapes.length;) {
    let j = i;
    while (j < sinSolapes.length && sinSolapes[j].momento.slice(0, 10) === sinSolapes[i].momento.slice(0, 10)) j++;
    const delDia = sinSolapes.slice(i, j);
    if (delDia.length <= MAX_POR_DIA_RETO) lista.push(...delDia);
    else {   // Fisher-Yates parcial sobre las posiciones; después, en su orden
      const posiciones = delDia.map((_, k) => k);
      for (let k = 0; k < MAX_POR_DIA_RETO; k++) {
        const x = k + Math.floor(azar() * (posiciones.length - k));
        [posiciones[k], posiciones[x]] = [posiciones[x], posiciones[k]];
      }
      lista.push(...posiciones.slice(0, MAX_POR_DIA_RETO).sort((a, b) => a - b).map((k) => delDia[k]));
    }
    i = j;
  }
  return lista;
}

/** De las ventanas con al menos `minimo` setups (20), la de menos vistos; si empatan, una al azar. Null si ninguna llega. */
/**
 * La lista del competitivo: toma los candidatos en el orden en que llegan (ya al azar) y se queda con cada uno que no se
 * solape con otro elegido del mismo activo ni llene más de 5 de su día UTC, hasta `n`. Devuelve la lista por momento,
 * como la del reto libre: así ningún gráfico enseña cómo acaba un setup que aún está por delante.
 */
export function elegirListaTorneo(candidatos: CandidatoReto[], n: number): CandidatoReto[] {
  const tramos = new Map<string, [number, number][]>();
  const porDia = new Map<string, number>();
  const elegidos: CandidatoReto[] = [];
  for (const s of candidatos) {
    if (elegidos.length >= n) break;
    const inicio = Date.parse(s.momento);
    const fin = inicio + s.cierre * 60_000;
    const delActivo = tramos.get(s.activo) ?? [];
    const dia = s.momento.slice(0, 10);
    if ((porDia.get(dia) ?? 0) >= MAX_POR_DIA_RETO || delActivo.some(([a, b]) => inicio < b && a < fin)) continue;
    delActivo.push([inicio, fin]);
    tramos.set(s.activo, delActivo);
    porDia.set(dia, (porDia.get(dia) ?? 0) + 1);
    elegidos.push(s);
  }
  return elegidos.sort((a, b) => (a.momento < b.momento ? -1 : a.momento > b.momento ? 1 : a.id < b.id ? -1 : 1));
}

export function elegirVentana(listas: { lista: CandidatoReto[]; vistos: number }[], azar: () => number, minimo = MIN_SETUPS_RETO): number | null {
  const validas = listas.map((l, i) => ({ ...l, i })).filter((l) => l.lista.length >= minimo);
  if (validas.length === 0) return null;
  const menos = Math.min(...validas.map((l) => l.vistos));
  const empatados = validas.filter((l) => l.vistos === menos);
  return empatados[Math.floor(azar() * empatados.length)].i;
}

/** «Día 7 de 22 · 3 de 5 hoy» del setup en `indice` (o del último, si el reto ya acabó). */
export function posicionDia(momentos: string[], indice: number): { dia: number; dias: number; hoy: number; hoyTotal: number } {
  if (momentos.length === 0) return { dia: 0, dias: 0, hoy: 0, hoyTotal: 0 };
  const dias = momentos.map((m) => m.slice(0, 10));
  const distintos = [...new Set(dias)];
  const i = Math.min(indice, momentos.length - 1);
  const delDia = dias.filter((d) => d === dias[i]).length;
  const antesHoy = dias.slice(0, i).filter((d) => d === dias[i]).length;
  return { dia: distintos.indexOf(dias[i]) + 1, dias: distintos.length, hoy: antesHoy + 1, hoyTotal: delDia };
}

/** Segundos del «después» que se pueden enseñar: hasta que empieza el siguiente setup del mismo activo (o todos). */
export function recorteDespues(setup: { momento: string }, siguienteMismoActivo: { momento: string } | null): number | null {
  if (!siguienteMismoActivo) return null;
  return (Date.parse(siguienteMismoActivo.momento) - Date.parse(setup.momento)) / 1000;
}

/** Solo las velas que se cierran antes del límite (segundos desde el momento del setup). */
export function recortarVelas<T extends Partial<Record<Temporalidad, Vela[]>>>(velas: T, limite: number | null): T {
  if (limite === null) return velas;
  const recortadas: Partial<Record<Temporalidad, Vela[]>> = {};
  for (const [tf, lista] of Object.entries(velas) as [Temporalidad, Vela[] | undefined][]) {
    if (lista) recortadas[tf] = lista.filter((v) => v[0] + DURACION[tf] <= limite);
  }
  return recortadas as T;
}
