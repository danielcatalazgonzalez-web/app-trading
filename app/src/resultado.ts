import type { Decision, Direccion, Nivel, ResultadoSetup } from "./api/tipos";
import { formatearMinutos, formatearR } from "./graficos/formato";
import { T } from "./textos";

export interface VistaResultado {
  lado: Direccion;                          // el lado cuyo resultado se muestra
  toca: "objetivo" | "stop" | "tiempo";
  minutos: number;
  r: number;
  operado: boolean;                         // cuenta como operación del usuario
  titular: string;
  frase: string | null;
}

/** Nivel 2 con compra o venta: el lado elegido. En lo demás: el de la estrategia. */
export function ladoDelResultado(nivel: Nivel, decision: Decision, res: ResultadoSetup): Direccion {
  return nivel === 2 && (decision === "compra" || decision === "venta") ? decision : res.direccion;
}

export function vistaResultado(nivel: Nivel, decision: Decision, res: ResultadoSetup): VistaResultado {
  const lado = ladoDelResultado(nivel, decision, res);
  const { r, toca, minutos } = res[lado];
  const tiempo = formatearMinutos(minutos);
  const titular = toca === "objetivo" ? T.resultado.tocoObjetivo(tiempo) : toca === "stop" ? T.resultado.tocoStop(tiempo) : T.resultado.tiempo(tiempo);
  const base = { lado, toca, minutos, r, titular };
  if (nivel === 1) {
    if (decision === "entraria") return { ...base, operado: true, frase: null };
    const frase = r < 0 ? T.resultado.librado(formatearR(r)) : r > 0 ? T.resultado.perdido(formatearR(r)) : T.resultado.tablas;
    return { ...base, operado: false, frase };
  }
  if (decision === "no_operar") {
    return { ...base, operado: false, frase: T.resultado.noOperar(formatearR(res.compra.r), formatearR(res.venta.r)) };
  }
  return { ...base, operado: true, frase: T.resultado.estrategia(res.direccion) };
}
