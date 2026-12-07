import { describe, expect, it } from "vitest";
import { eurosDeDistancia, posicionReto, spreadTipico, textoLote } from "./lotes";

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

describe("spread típico de cada activo, en la unidad del setup", () => {
  it("el de la fábrica: 2 pips en el EUR/CHF y 0,03 $ en la plata", () => {
    expect(spreadTipico("eurchf")).toBe(2);
    expect(spreadTipico("xagusd")).toBe(0.03);
  });

  it("los 20 que no son cripto lo tienen; Bitcoin y Ethereum no (es un % del precio, que la app no ve), ni uno desconocido", () => {
    for (const activo of ACTIVOS.filter((a) => a !== "btcusd" && a !== "ethusd")) expect(spreadTipico(activo), activo).toBeGreaterThan(0);
    expect(spreadTipico("btcusd")).toBeNull();
    expect(spreadTipico("ethusd")).toBeNull();
    expect(spreadTipico("nuevo")).toBeNull();
  });
});

describe("lotes y margen del reto de fondeo, en dólares", () => {
  it("los lotes: los $ en juego entre lo que vale el stop con 1 lote", () => {
    expect(posicionReto("xauusd", 4.2, 100)!.lotes).toBeCloseTo(100 / 420);              // 4,20 $ × 100 onzas
    expect(posicionReto("eurusd", 20, 100)!.lotes).toBeCloseTo(0.5);                     // 20 pips × 10 $
    expect(posicionReto("usdjpy", 20, 100)!.lotes).toBeCloseTo(100 / (20 * 1000 * 0.0058 / 0.86));   // 20 pips × 1.000 ¥
    expect(posicionReto("ger40", 20, 100)!.lotes).toBeCloseTo(100 / (20 * 25 / 0.86));  // 20 puntos × 25 €
  });

  it("el margen, aproximado: lo que mueve 1 lote al precio de referencia, entre el apalancamiento de fondeo", () => {
    const unLote = (activo: string) => posicionReto(activo, 1, posicionReto(activo, 1, 1)!.lotes ** -1)!;
    expect(unLote("eurusd").lotes).toBeCloseTo(1);
    expect(unLote("eurusd").margen).toBeCloseTo(100_000 / 0.86 / 100);   // 100.000 EUR a 1:100
    expect(unLote("usdjpy").margen).toBeCloseTo(1000);                   // 100.000 USD a 1:100
    expect(unLote("xauusd").margen).toBeCloseTo(4000);                   // 100 onzas × 2.000 $ a 1:50
    expect(unLote("brentusd").margen).toBeCloseTo(8000);                 // 1.000 barriles × 80 $ a 1:10
    expect(unLote("spx500").margen).toBeCloseTo(11_250);                 // 50 $ × 4.500 puntos a 1:20
    expect(unLote("btcusd").margen).toBeCloseTo(20_000);                 // 1 BTC × 40.000 $ a 1:2
  });

  it("cada uno de los 22 activos tiene lotes y margen; uno sin lote conocido, no", () => {
    for (const activo of ACTIVOS) expect(posicionReto(activo, 10, 100)?.margen, activo).toBeGreaterThan(0);
    expect(posicionReto("nuevo", 10, 100)).toBeNull();
  });
});
