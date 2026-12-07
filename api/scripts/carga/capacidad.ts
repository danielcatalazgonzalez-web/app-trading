/**
 * Cuántos jugadores al día caben en las cuotas del plan gratuito, sabiendo lo que gasta cada uno (simulación de carga
 * del 2026-12-07). Sin Node: lo prueban las pruebas de la API (test/capacidad-carga.test.ts).
 */
export interface Gasto {
  peticiones: number;
  leidas: number;
  escritas: number;
  r2A: number;
  r2B: number;
}

export type Limite = "peticiones" | "leidas" | "escritas" | "usuariosFirebase" | "r2B" | "r2A";

/**
 * Las cuotas diarias del plan gratuito (consultadas el 2026-12-07): Workers 100.000 peticiones; D1 5 millones de filas
 * leídas y 100.000 escritas (desde el 2026-09-01, al pasarse, D1 falla hasta las 00:00 UTC); Firebase con Identity
 * Platform en el plan Spark, 3.000 usuarios activos al día; R2, 10 millones de lecturas (clase B) y 1 millón de
 * escrituras (clase A) al mes, aquí repartidas en 30 días.
 */
export const CUOTAS_GRATIS: Record<Limite, number> = {
  peticiones: 100_000,
  leidas: 5_000_000,
  escritas: 100_000,
  usuariosFirebase: 3_000,
  r2B: Math.floor(10_000_000 / 30),
  r2A: Math.floor(1_000_000 / 30),
};

export const NOMBRES_LIMITE: Record<Limite, string> = {
  peticiones: "peticiones a la API (Workers)",
  leidas: "filas leídas de la base (D1)",
  escritas: "filas escritas en la base (D1)",
  usuariosFirebase: "usuarios activos en Firebase",
  r2B: "lecturas de ficheros (R2)",
  r2A: "escrituras de ficheros (R2)",
};

export const gastoVacio = (): Gasto => ({ peticiones: 0, leidas: 0, escritas: 0, r2A: 0, r2B: 0 });

/** El gasto de un jugador medio de una mezcla de perfiles (los pesos no tienen por qué sumar 1). */
export function mezclar(perfiles: { gasto: Gasto; peso: number }[]): Gasto {
  const pesoTotal = perfiles.reduce((s, p) => s + p.peso, 0);
  if (pesoTotal <= 0) throw new Error("La mezcla necesita algún peso positivo");
  const medio = gastoVacio();
  for (const { gasto, peso } of perfiles) {
    for (const k of Object.keys(medio) as (keyof Gasto)[]) medio[k] += (gasto[k] * peso) / pesoTotal;
  }
  return medio;
}

export interface Capacidad {
  /** Jugadores al día que caben en cada cuota (Infinity si el jugador no gasta de ella). */
  porLimite: Record<Limite, number>;
  maximo: number;
  /** La cuota que se acaba antes. */
  primero: Limite;
}

/**
 * Cuántos jugadores como `jugador` caben al día, después de lo que gasta la propia app sin nadie (`fijo`: la tarea
 * programada). Cada jugador cuenta como un usuario activo de Firebase.
 */
export function capacidadDiaria(jugador: Gasto, fijo: Gasto = gastoVacio(), cuotas: Record<Limite, number> = CUOTAS_GRATIS): Capacidad {
  const cabe = (cuota: number, usado: number, porJugador: number) =>
    porJugador <= 0 ? Infinity : Math.max(0, Math.floor((cuota - usado) / porJugador));
  const porLimite: Record<Limite, number> = {
    peticiones: cabe(cuotas.peticiones, fijo.peticiones, jugador.peticiones),
    leidas: cabe(cuotas.leidas, fijo.leidas, jugador.leidas),
    escritas: cabe(cuotas.escritas, fijo.escritas, jugador.escritas),
    usuariosFirebase: cuotas.usuariosFirebase,
    r2B: cabe(cuotas.r2B, fijo.r2B, jugador.r2B),
    r2A: cabe(cuotas.r2A, fijo.r2A, jugador.r2A),
  };
  const primero = (Object.keys(porLimite) as Limite[]).reduce((a, b) => (porLimite[b] < porLimite[a] ? b : a));
  return { porLimite, maximo: porLimite[primero], primero };
}

/** Percentil `p` (0-100) de una lista de números, por el método del rango más cercano. */
export function percentil(valores: number[], p: number): number {
  if (!valores.length) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const i = Math.min(ordenados.length - 1, Math.max(0, Math.ceil((p / 100) * ordenados.length) - 1));
  return ordenados[i];
}
