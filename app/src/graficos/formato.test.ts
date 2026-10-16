import { describe, expect, it } from "vitest";
import { formatearDinero, formatearDistancia, formatearEuros, formatearMinutos, formatearR } from "./formato";

const _ = "\u00a0";   // espacio que no se parte: la cifra y su unidad nunca quedan en líneas distintas

describe("formato", () => {
  it.each([
    [6.3, "$", 2, `+6,30${_}$`],
    [-3.3, "pips", 1, `−3,3${_}pips`],
    [0, "$", 2, `0,00${_}$`],
    [-0.001, "$", 2, `0,00${_}$`],
    [12345.678, "$", 2, `+12.345,68${_}$`],
    [-1234.5, "puntos", 1, `−1234,5${_}puntos`],
  ])("%d %s con %d decimales → %s", (v, unidad, d, esperado) => {
    expect(formatearDistancia(v, unidad, d)).toBe(esperado);
  });
  it("euros: enteros con signo; por debajo de 10 €, con céntimos", () => {
    expect(formatearEuros(104.92)).toBe(`+105${_}€`);
    expect(formatearEuros(-46.98)).toBe(`−47${_}€`);
    expect(formatearEuros(8.6)).toBe(`+8,60${_}€`);
    expect(formatearEuros(25000, false)).toBe(`25.000${_}€`);
    expect(formatearEuros(-1393.4)).toBe(`−1.393${_}€`);   // con punto de miles también en las de 4 cifras: se lee mejor
  });
  it("dinero en otra moneda, con las mismas reglas que los euros: los $ del reto de fondeo", () => {
    expect(formatearDinero(124.3, "$")).toBe(`+124${_}$`);
    expect(formatearDinero(-1393.4, "$")).toBe(`−1.393${_}$`);
    expect(formatearDinero(-7, "$")).toBe(`−7,00${_}$`);
    expect(formatearDinero(104.92, "€")).toBe(formatearEuros(104.92));
  });
  it("R con dos decimales y signo", () => {
    expect(formatearR(1.4712)).toBe(`+1,47${_}R`);
    expect(formatearR(-1.0316)).toBe(`−1,03${_}R`);
  });
  it.each([[47, `47${_}min`], [120, `2${_}h`], [200, `3${_}h 20${_}min`], [2880, `2${_}d`], [3000, `2${_}d 2${_}h`]])("%i minutos → %s", (m, t) => {
    expect(formatearMinutos(m)).toBe(t);
  });
});
