/**
 * Simulación que fija los cortes de los rangos (spec del hito 8, §4.5): una población de jugadores al azar, que dicen
 * siempre lo mismo o que le ganan al azar, juega por turnos contra los setups con Glicko-2 (personas y setups, cada setup
 * con su puntuación por nivel). A y B salen de los percentiles del azar. Pura y reproducible: misma semilla, mismo informe.
 */
import { crearAleatorio } from "./aleatorio";
import { reiniciar } from "./competir";
import { type Glicko, MARGEN_INICIAL, PUNTUACION_INICIAL, VOLATILIDAD_INICIAL } from "./glicko";
import type { CategoriasSetup, DecisionRevelada } from "./progreso";
import { type ClaseSetup, type Dificultad, FRECUENCIAS, claseDe, jugarPartida, setupInicial } from "./puntuacion";
import type { Cortes } from "./rangos";

export interface SetupSimulado { id: string; dificultad: Dificultad; direccion: "compra" | "venta"; rCompra: number; rVenta: number }
/**
 * «azar»: en el nivel 1, «Entraría» o «No entraría» al 50 %; en el nivel 2, una de las tres opciones. «siempre_no»: «No
 * entraría» («No operar» en el nivel 2). «siempre_si»: «Entraría» (en el nivel 2, la dirección de la estrategia).
 * «ventaja»: acierta cada clase con la probabilidad del azar (½ o ⅓) más `puntos`/100, y si falla elige otra opción al azar.
 */
export type TipoJugador = { tipo: "azar" | "siempre_no" | "siempre_si"; nivel: 1 | 2 } | { tipo: "ventaja"; puntos: 5 | 10 | 20; nivel: 1 | 2 };
/** Cada jugador juega `decisiones` setups distintos; su puntuación se apunta tras las de `puntosDeControl`. */
/** `reinicioEn`: tras esa partida, el reinicio de temporada a todos (spec del hito 9, §5.2). */
export interface Poblacion { jugadores: TipoJugador[]; decisiones: number; puntosDeControl: number[]; reinicioEn?: number }
/** Puntuaciones por tipo (`claveTipo`) y punto de control, en el orden de los jugadores, y las frecuencias con que se jugó. */
export interface InformeSimulacion { porTipo: Record<string, Record<number, number[]>>; frecuencias: typeof FRECUENCIAS }

/** «azar n1», «siempre_no n1», «ventaja 20 n2»… */
export function claveTipo(t: TipoJugador): string {
  return t.tipo === "ventaja" ? `ventaja ${t.puntos} n${t.nivel}` : `${t.tipo} n${t.nivel}`;
}

const SIN_CATEGORIAS: CategoriasSetup = { activo: "", estrategia: "", tendencia: "", volatilidad: "", sesion: "", dificultad: "" };
/** El setup como decisión del nivel, aún sin decidir: lo que necesitan `claseDe` y `jugarPartida`. */
const comoDecision = (s: SetupSimulado, nivel: 1 | 2): DecisionRevelada =>
  ({ setup: s.id, nivel, decision: "", direccion: s.direccion, rCompra: s.rCompra, rVenta: s.rVenta, categorias: SIN_CATEGORIAS });

/** Qué parte del catálogo es cada clase en su nivel, en milésimas: la clase mayor se lleva lo que falte para sumar 1. */
export function frecuenciasDe(setups: SetupSimulado[]): typeof FRECUENCIAS {
  const nivel1: Record<string, number> = { gana: 0, pierde: 0 };
  const nivel2: Record<string, number> = { compra: 0, venta: 0, ninguna: 0 };
  for (const s of setups) {
    nivel1[claseDe(comoDecision(s, 1))]++;
    nivel2[claseDe(comoDecision(s, 2))]++;
  }
  return {
    1: enMilesimas(nivel1, setups.length) as (typeof FRECUENCIAS)[1],
    2: enMilesimas(nivel2, setups.length) as (typeof FRECUENCIAS)[2],
  };
}

function enMilesimas(cuentas: Record<string, number>, total: number): Record<string, number> {
  const milesimas = Object.fromEntries(Object.entries(cuentas).map(([clase, n]) => [clase, Math.round((1000 * n) / total)]));
  const mayor = Object.keys(milesimas).reduce((a, b) => (milesimas[b] > milesimas[a] ? b : a));
  milesimas[mayor] += 1000 - Object.values(milesimas).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(milesimas).map(([clase, m]) => [clase, m / 1000]));
}

/** La del lanzamiento (spec §4.5): 2.000 jugadores, la mitad al azar, un 10 % de cada «siempre» y el resto con ventaja. */
export function poblacionLanzamiento(): Poblacion {
  const veces = (n: number, t: TipoJugador): TipoJugador[] => Array.from({ length: n }, () => t);
  return {
    jugadores: [
      ...veces(500, { tipo: "azar", nivel: 1 }), ...veces(500, { tipo: "azar", nivel: 2 }),
      ...veces(200, { tipo: "siempre_no", nivel: 1 }), ...veces(200, { tipo: "siempre_si", nivel: 1 }),
      ...([5, 10, 20] as const).flatMap((puntos) =>
        ([1, 2] as const).flatMap((nivel) => veces(100, { tipo: "ventaja", puntos, nivel }))),
    ],
    decisiones: 1000,
    puntosDeControl: [100, 300, 1000],
  };
}

const OPCIONES: Record<1 | 2, readonly string[]> = { 1: ["entraria", "no_entraria"], 2: ["compra", "venta", "no_operar"] };
const ACIERTO: Record<ClaseSetup, string> =
  { gana: "entraria", pierde: "no_entraria", compra: "compra", venta: "venta", ninguna: "no_operar" };

function decidir(t: TipoJugador, s: SetupSimulado, clase: ClaseSetup, azar: () => number): string {
  const opciones = OPCIONES[t.nivel];
  const una = (xs: readonly string[]) => xs[Math.floor(azar() * xs.length)];
  switch (t.tipo) {
    case "azar": return una(opciones);
    case "siempre_no": return t.nivel === 1 ? "no_entraria" : "no_operar";
    case "siempre_si": return t.nivel === 1 ? "entraria" : s.direccion;
    case "ventaja": {
      const acierto = ACIERTO[clase];
      return azar() < 1 / opciones.length + t.puntos / 100 ? acierto : una(opciones.filter((o) => o !== acierto));
    }
  }
}

/**
 * Por turnos: todos juegan su partida i antes de la i + 1. Cada jugador, setups al azar sin repetir y en su nivel; cada
 * partida mueve al jugador y al setup (`jugarPartida`). Sin `f`, las frecuencias del propio catálogo.
 */
export function simular(setups: SetupSimulado[], p: Poblacion, semilla: number, f: typeof FRECUENCIAS = frecuenciasDe(setups)):
    InformeSimulacion {
  if (p.decisiones > setups.length || p.puntosDeControl.some((c) => !Number.isInteger(c) || c < 1 || c > p.decisiones)) {
    throw new Error(`Población imposible con ${setups.length} setups: ${p.decisiones} decisiones, controles ${p.puntosDeControl.join(", ")}`);
  }
  const azar = crearAleatorio(semilla);
  const plantillas = { 1: setups.map((s) => comoDecision(s, 1)), 2: setups.map((s) => comoDecision(s, 2)) };
  const clases = { 1: plantillas[1].map(claseDe), 2: plantillas[2].map(claseDe) };
  const puntuacionSetup = { 1: setups.map((s) => setupInicial(1, s.dificultad)), 2: setups.map((s) => setupInicial(2, s.dificultad)) };
  const jugadores = p.jugadores.map((tipo) => ({
    tipo,
    clave: claveTipo(tipo),
    glicko: { puntuacion: PUNTUACION_INICIAL, margen: MARGEN_INICIAL, volatilidad: VOLATILIDAD_INICIAL } as Glicko,
    vistos: new Set<number>(),
  }));
  const porTipo: InformeSimulacion["porTipo"] = {};
  for (const j of jugadores) porTipo[j.clave] ??= Object.fromEntries(p.puntosDeControl.map((c) => [c, []]));

  for (let partida = 1; partida <= p.decisiones; partida++) {
    for (const j of jugadores) {
      let k: number;
      do k = Math.floor(azar() * setups.length); while (j.vistos.has(k));
      j.vistos.add(k);
      const nivel = j.tipo.nivel;
      const d = { ...plantillas[nivel][k], decision: decidir(j.tipo, setups[k], clases[nivel][k], azar) };
      const { usuario, setup } = jugarPartida(j.glicko, puntuacionSetup[nivel][k], d, f);
      j.glicko = usuario;
      puntuacionSetup[nivel][k] = setup;
    }
    if (p.puntosDeControl.includes(partida)) for (const j of jugadores) porTipo[j.clave][partida].push(j.glicko.puntuacion);
    if (partida === p.reinicioEn) for (const j of jugadores) j.glicko = reiniciar(j.glicko);
  }
  return { porTipo, frecuencias: f };
}

/** Percentil `q` (de 0 a 1) con interpolación lineal entre los valores ordenados. */
export function percentilDe(valores: readonly number[], q: number): number {
  if (valores.length === 0) throw new Error("Percentil de una lista vacía");
  const orden = [...valores].sort((a, b) => a - b);
  const posicion = q * (orden.length - 1);
  const i = Math.floor(posicion);
  return i + 1 < orden.length ? orden[i] + (posicion - i) * (orden[i + 1] - orden[i]) : orden[i];
}

/** Los tipos sin ventaja: los que fijan A y B (decisión del autor del 2026-10-25 tras la simulación). */
const SIN_VENTAJA: readonly TipoJugador[] = (["azar", "siempre_no", "siempre_si"] as const)
  .flatMap((tipo) => ([1, 2] as const).map((nivel) => ({ tipo, nivel })));

/** Las puntuaciones de los tipos sin ventaja que hay en el informe, una lista por tipo y punto de control. */
export function puntuacionesSinVentaja(i: InformeSimulacion): number[][] {
  return SIN_VENTAJA.flatMap((t) => Object.values(i.porTipo[claveTipo(t)] ?? {}));
}

/**
 * A, el mayor p95 de los tipos sin ventaja en los puntos de control; B, el menor p5. Se redondean hacia fuera (A hacia
 * arriba y B hacia abajo) para que el redondeo no meta a nadie de más en Avanzado ni en Principiante.
 */
export function cortesDe(i: InformeSimulacion): Cortes {
  const listas = puntuacionesSinVentaja(i);
  if (listas.length === 0) throw new Error("El informe no tiene jugadores sin ventaja");
  return {
    a: Math.ceil(Math.max(...listas.map((xs) => percentilDe(xs, 0.95)))),
    b: Math.floor(Math.min(...listas.map((xs) => percentilDe(xs, 0.05)))),
  };
}
