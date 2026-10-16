import type { ResultadoLado } from "@app/nucleo";
import type { Decision, Direccion, Nivel, ResultadoSetup } from "./api/tipos";
import { formatearImporte, formatearMinutos } from "./graficos/formato";
import { T } from "./textos";

export interface VistaResultado {
  lado: Direccion;                          // el lado cuyo resultado se muestra
  toca: "objetivo" | "stop" | "tiempo";
  minutos: number;
  r: number;
  importe: number | null;                   // la R en dinero: euros con 1 lote, o los $ del saldo en el reto (null: solo R)
  spread: number | null;                    // lo que el spread le quita a ese resultado, en esa moneda (negativo; null si no se sabe)
  operado: boolean;                         // cuenta como operación del usuario
  titular: string;
  frase: string | null;
}

/** Nivel 2 con compra o venta: el lado elegido. En lo demás: el de la estrategia. */
export function ladoDelResultado(nivel: Nivel, decision: Decision, res: ResultadoSetup): Direccion {
  return nivel === 2 && (decision === "compra" || decision === "venta") ? decision : res.direccion;
}

/**
 * Coste del spread en R. La fábrica lo resta de cada resultado: si toca el stop, la R bruta es −1; si toca el objetivo,
 * objetivo / stop. El spread es el mismo en los dos lados, así que basta con uno que no acabara por tiempo.
 */
export function costeSpreadR(antes: { stop: number; objetivo: number }, res: ResultadoSetup): number | null {
  const bruta = (l: ResultadoLado) => (l.toca === "stop" ? -1 : l.toca === "objetivo" ? antes.objetivo / antes.stop : null);
  for (const lado of [res.compra, res.venta]) {
    const b = bruta(lado);
    if (b !== null) return Math.max(0, b - lado.r);
  }
  return null;
}

/**
 * `eurosPorR`: lo que vale 1 R (la distancia al stop) con 1 lote; con él, el resultado y las frases van en euros y R.
 * En el reto de fondeo, los $ de 1 R con el riesgo elegido (solo si se entró: sin entrar no había dinero en juego, y
 * las frases quedan en R). `spreadR`: el coste del spread en R (`costeSpreadR`), que con dinero se enseña aparte para que
 * cuadre con la tarjeta.
 */
export function vistaResultado(nivel: Nivel, decision: Decision, res: ResultadoSetup, eurosPorR: number | null = null,
                               spreadR: number | null = null): VistaResultado {
  const lado = ladoDelResultado(nivel, decision, res);
  const { r, toca, minutos } = res[lado];
  const enTexto = (valor: number) => formatearImporte(valor, eurosPorR);   // para las frases
  const tiempo = formatearMinutos(minutos);
  const titular = toca === "objetivo" ? T.resultado.tocoObjetivo(tiempo) : toca === "stop" ? T.resultado.tocoStop(tiempo) : T.resultado.tiempo(tiempo);
  const importe = eurosPorR === null ? null : r * eurosPorR;
  const spread = eurosPorR === null || spreadR === null || spreadR < 0.005 ? null : -spreadR * eurosPorR;
  const base = { lado, toca, minutos, r, importe, spread, titular };
  if (nivel === 1) {
    if (decision === "entraria") return { ...base, operado: true, frase: null };
    const frase = r < 0 ? T.resultado.librado(enTexto(r)) : r > 0 ? T.resultado.perdido(enTexto(r)) : T.resultado.tablas;
    return { ...base, operado: false, frase };
  }
  if (decision === "no_operar") {
    return { ...base, operado: false, frase: T.resultado.noOperar(enTexto(res.compra.r), enTexto(res.venta.r)) };
  }
  return { ...base, operado: true, frase: T.resultado.estrategia(res.direccion) };
}

/**
 * El tono del latido del borde al revelarse: bueno si lo es para el usuario (entró y ganó, o no entró y se libró del
 * stop) y fuerte si entró (se jugaba algo). Sin toque (se cerró por tiempo) o en tablas, no late.
 */
export function tonoDelResultado(v: VistaResultado): { bueno: boolean; fuerte: boolean } | null {
  if (v.r === 0 || v.toca === "tiempo") return null;
  return { bueno: v.operado ? v.r > 0 : v.r < 0, fuerte: v.operado };
}
