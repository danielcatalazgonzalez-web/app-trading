/**
 * El mapa del ojo y las comparaciones múltiples (auditoría del 2026-11-04, §6.2; anexo, bug #8): juzga unas 40 casillas a
 * la vez y, sin corregir, entre 1 de cada 4 y 1 de cada 3 jugadores que deciden al azar veían alguna «Ventaja sólida». Con
 * la corrección de Holm-Bonferroni (decisión del autor), como mucho 1 de cada 20. Los jugadores, como en el guion de la
 * auditoría (`escaneos/nucleo/mapa-negativo.ts`): 1.000 decisiones de nivel 1 al azar, repartidas entre las categorías.
 */
import { describe, expect, it } from "vitest";
import { type DecisionRevelada, mapaDelOjo } from "../src";

function generador(semilla: number) {
  let s = semilla;
  const azar = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const elige = <T,>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)];
  return { azar, elige };
}
const SPREAD = 0.06;
const ACTIVOS = ["eurusd", "gbpusd", "usdjpy", "usdchf", "audusd", "usdcad", "nzdusd", "eurgbp", "eurjpy", "gbpjpy", "xauusd", "xagusd",
  "brent", "us500", "nas100", "ger40", "uk100", "jpn225", "btcusd", "ethusd", "audjpy", "eurchf"];

/** `n` decisiones de nivel 1; con `ojo`, en ese activo entra solo en los que ganan (y no entra en los que pierden). */
function jugador(semilla: number, n: number, ojo?: string): DecisionRevelada[] {
  const { azar, elige } = generador(semilla);
  return Array.from({ length: n }, (_, i) => {
    const ratio = elige([1.2, 1.5, 2, 2.5]);
    const u = azar();
    const x = azar() - 0.5;
    const s = u < 0.15 ? { rCompra: x - SPREAD, rVenta: -x - SPREAD }
      : u < 0.575 ? { rCompra: ratio - SPREAD, rVenta: -1 - SPREAD } : { rCompra: -1 - SPREAD, rVenta: ratio - SPREAD };
    const direccion = azar() < 0.5 ? "compra" : "venta";
    const activo = elige(ACTIVOS);
    const gana = (direccion === "compra" ? s.rCompra : s.rVenta) > 0;
    const decision = ojo === activo ? (gana ? "entraria" : "no_entraria") : elige(["entraria", "no_entraria", "dudo"]);
    return {
      id: i + 1, setup: `s${semilla}-${i}`, nivel: 1, decision, direccion, rCompra: s.rCompra, rVenta: s.rVenta, fecha: "2026-10-01T00:00:00Z",
      categorias: { activo, estrategia: elige(["cruce_medias", "rebote_rsi", "cruce_macd", "bollinger", "ruptura_rango", "retroceso_tendencia"]),
        tendencia: elige(["alcista", "bajista", "rango"]), volatilidad: elige(["baja", "normal", "alta"]), sesion: elige(["asia", "londres", "nueva_york", "cierre"]),
        dificultad: elige(["facil", "media", "dificil"]) },
    } as DecisionRevelada;
  });
}

describe("el mapa del ojo con decisiones al azar", () => {
  it("como mucho 1 de cada 20 jugadores al azar ve alguna casilla verde (antes, entre 1 de cada 4 y 1 de cada 3)", () => {
    const JUGADORES = 60;
    let conVerde = 0;
    let juzgadas = 0;
    for (let j = 0; j < JUGADORES; j++) {
      const { celdas } = mapaDelOjo(jugador(1000 + j, 1000), 1);
      juzgadas += celdas.filter((c) => c.veredicto?.p != null).length;
      if (celdas.some((c) => c.veredicto?.estado === "verde")) conVerde++;
    }
    expect(juzgadas / JUGADORES).toBeGreaterThan(30);   // de verdad se juzgan muchas casillas a la vez
    expect(conVerde / JUGADORES).toBeLessThanOrEqual(0.05 + 0.03);   // el 5 % de Holm, con el margen de 60 jugadores
  }, 120_000);

  it("un ojo de verdad en una casilla sigue saliendo verde", () => {
    const { celdas } = mapaDelOjo(jugador(7, 1000, "xauusd"), 1);
    expect(celdas.find((c) => c.dimension === "activo" && c.valor === "xauusd")?.veredicto?.estado).toBe("verde");
  }, 60_000);
});
