import { RIESGO_MAX, RIESGO_MIN, aplicarDecision } from "@app/nucleo";

const centesimas = (x: number) => Math.round(x * 100) / 100;

/**
 * Los pasos del deslizador del riesgo (spec del hito 7, fila del 2026-10-16): de 0,05 % en 0,05 % hasta el 1 %, de
 * 0,25 % hasta el 5 % y de 0,5 % hasta el 10 %: más finos en los riesgos pequeños, que son los habituales.
 */
export const PASOS_RIESGO: readonly number[] = (() => {
  const pasos: number[] = [];
  for (let r = RIESGO_MIN; r <= RIESGO_MAX + 1e-9; r = centesimas(r + (r < 1 - 1e-9 ? 0.05 : r < 5 - 1e-9 ? 0.25 : 0.5))) pasos.push(centesimas(r));
  return pasos;
})();

/** El paso más cercano a un riesgo (uno guardado de antes puede no estar en los pasos). */
export function indiceRiesgo(riesgo: number): number {
  let mejor = 0;
  PASOS_RIESGO.forEach((r, i) => {
    if (Math.abs(r - riesgo) < Math.abs(PASOS_RIESGO[mejor] - riesgo) - 1e-9) mejor = i;
  });
  return mejor;
}

export const subirRiesgo = (riesgo: number) => PASOS_RIESGO.find((r) => r > riesgo + 1e-9) ?? PASOS_RIESGO.at(-1)!;
export const bajarRiesgo = (riesgo: number) => PASOS_RIESGO.findLast((r) => r < riesgo - 1e-9) ?? PASOS_RIESGO[0];

/**
 * Si tocar el stop (−1 R) con ese riesgo acabaría el reto, en qué límite: las reglas del núcleo, con el saldo al
 * empezar el día del setup que toca. Importes en céntimos.
 */
export function avisoLimite(reto: { saldo: number; saldoInicioDia: number; capital: number }, riesgo: number): "diario" | "total" | null {
  const { final } = aplicarDecision({ capital: reto.capital, saldo: reto.saldo, saldoDia: reto.saldoInicioDia, dia: "hoy", respondidos: 0 },
                                    { riesgo, r: -1, dia: "hoy" });
  return final === "limite_total" ? "total" : final === "limite_diario" ? "diario" : null;
}
