import { describe, expect, it } from "vitest";
import { formatearDistancia, formatearMinutos, formatearR } from "./formato";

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
  it("R con dos decimales y signo", () => {
    expect(formatearR(1.4712)).toBe("+1,47 R");
    expect(formatearR(-1.0316)).toBe("−1,03 R");
  });
  it.each([[47, "47 min"], [120, "2 h"], [200, "3 h 20 min"], [2880, "2 d"], [3000, "2 d 2 h"]])("%i minutos → %s", (m, t) => {
    expect(formatearMinutos(m)).toBe(t);
  });
});
