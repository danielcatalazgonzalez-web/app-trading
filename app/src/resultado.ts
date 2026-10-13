import type { Decision, Direccion, Nivel, ResultadoSetup } from "./api/tipos";
import { formatearImporte, formatearMinutos } from "./graficos/formato";
import { T } from "./textos";

export interface VistaResultado {
  lado: Direccion;                          // el lado cuyo resultado se muestra
  toca: "objetivo" | "stop" | "tiempo";
  minutos: number;
  r: number;
  euros: number | null;                     // la R en euros con 1 lote (null si no se enseñan euros)
  operado: boolean;                         // cuenta como operación del usuario
  titular: string;
  frase: string | null;
}

/** Nivel 2 con compra o venta: el lado elegido. En lo demás: el de la estrategia. */
export function ladoDelResultado(nivel: Nivel, decision: Decision, res: ResultadoSetup): Direccion {
  return nivel === 2 && (decision === "compra" || decision === "venta") ? decision : res.direccion;
}

/** `eurosPorR`: lo que vale 1 R (la distancia al stop) con 1 lote; con él, el resultado y las frases van en euros y R. */
export function vistaResultado(nivel: Nivel, decision: Decision, res: ResultadoSetup, eurosPorR: number | null = null): VistaResultado {
  const lado = ladoDelResultado(nivel, decision, res);
  const { r, toca, minutos } = res[lado];
  const importe = (valor: number) => formatearImporte(valor, eurosPorR);
  const tiempo = formatearMinutos(minutos);
  const titular = toca === "objetivo" ? T.resultado.tocoObjetivo(tiempo) : toca === "stop" ? T.resultado.tocoStop(tiempo) : T.resultado.tiempo(tiempo);
  const base = { lado, toca, minutos, r, euros: eurosPorR === null ? null : r * eurosPorR, titular };
  if (nivel === 1) {
    if (decision === "entraria") return { ...base, operado: true, frase: null };
    const frase = r < 0 ? T.resultado.librado(importe(r)) : r > 0 ? T.resultado.perdido(importe(r)) : T.resultado.tablas;
    return { ...base, operado: false, frase };
  }
  if (decision === "no_operar") {
    return { ...base, operado: false, frase: T.resultado.noOperar(importe(res.compra.r), importe(res.venta.r)) };
  }
  return { ...base, operado: true, frase: T.resultado.estrategia(res.direccion) };
}
