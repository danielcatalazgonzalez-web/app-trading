import { describe, expect, it } from "vitest";
import { formatearDistancia, formatearEuros, formatearMinutos, formatearR } from "./formato";

describe("formato", () => {
  it.each([
    [6.3, "$", 2, "+6,30 $"],
    [-3.3, "pips", 1, "−3,3 pips"],
    [0, "$", 2, "0,00 $"],
    [-0.001, "$", 2, "0,00 $"],
    [12345.678, "$", 2, "+12.345,68 $"],
    [-1234.5, "puntos", 1, "−1234,5 puntos"],
  ])("%d %s con %d decimales → %s", (v, unidad, d, esperado) => {
    expect(formatearDistancia(v, unidad, d)).toBe(esperado);
  });
  it("euros: enteros con signo; por debajo de 10 €, con céntimos", () => {
    expect(formatearEuros(104.92)).toBe("+105 €");
    expect(formatearEuros(-46.98)).toBe("−47 €");
    expect(formatearEuros(8.6)).toBe("+8,60 €");
    expect(formatearEuros(25000, false)).toBe("25.000 €");
    expect(formatearEuros(-1393.4)).toBe("−1.393 €");   // con punto de miles también en las de 4 cifras: se lee mejor
  });
  it("R con dos decimales y signo", () => {
    expect(formatearR(1.4712)).toBe("+1,47 R");
    expect(formatearR(-1.0316)).toBe("−1,03 R");
  });
  it.each([[47, "47 min"], [120, "2 h"], [200, "3 h 20 min"], [2880, "2 d"], [3000, "2 d 2 h"]])("%i minutos → %s", (m, t) => {
    expect(formatearMinutos(m)).toBe(t);
  });
});
