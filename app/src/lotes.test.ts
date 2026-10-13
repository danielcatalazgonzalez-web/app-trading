import { describe, expect, it } from "vitest";
import { eurosDeDistancia, textoLote } from "./lotes";

// Los 22 activos de la fábrica (spec del hito 10, §4).
const ACTIVOS = [
  "eurusd", "gbpusd", "usdjpy", "usdchf", "audusd", "usdcad", "nzdusd", "eurgbp", "eurjpy", "gbpjpy", "eurchf", "audjpy",
  "xauusd", "xagusd", "brentusd", "spx500", "nas100", "ger40", "uk100", "jp225", "btcusd", "ethusd",
];

describe("valor de un lote estándar en euros", () => {
  it("cada uno de los 22 activos tiene su lote", () => {
    for (const activo of ACTIVOS) {
      expect(eurosDeDistancia(activo, 1), activo).toBeGreaterThan(0);
      expect(textoLote(activo), activo).toMatch(/^1 lote = /);
    }
  });

  it("divisas (10 por pip; 1.000 ¥ en los pares con yen), oro, un índice en euros y cripto", () => {
    expect(eurosDeDistancia("eurusd", 12.2)).toBeCloseTo(12.2 * 10 * 0.86);
    expect(eurosDeDistancia("usdjpy", 20)).toBeCloseTo(20 * 1000 * 0.0058);
    expect(eurosDeDistancia("eurgbp", 10)).toBeCloseTo(10 * 10 * 1.15);
    expect(eurosDeDistancia("xauusd", 1.68)).toBeCloseTo(1.68 * 100 * 0.86);
    expect(eurosDeDistancia("ger40", 20)).toBeCloseTo(500);
    expect(eurosDeDistancia("btcusd", 130.64)).toBeCloseTo(130.64 * 0.86);
  });

  it("qué es 1 lote en cada activo, con «cambio aproximado» si no cotiza en euros", () => {
    expect(textoLote("eurusd")).toBe("1 lote = 100.000 EUR · cambio aproximado");
    expect(textoLote("xauusd")).toBe("1 lote = 100 onzas · cambio aproximado");
    expect(textoLote("ger40")).toBe("1 lote = 25 € por punto");
    expect(textoLote("btcusd")).toBe("1 lote = 1 BTC · cambio aproximado");
  });

  it("un activo sin lote conocido no tiene euros (se enseña solo la distancia)", () => {
    expect(eurosDeDistancia("nuevo", 10)).toBeNull();
    expect(textoLote("nuevo")).toBeNull();
  });
});
