import { expect, it } from "vitest";
import { etiquetaRiesgo, formatearDolares, formatearPct } from "./formato";

const _ = "\u00a0";   // espacio que no se parte: la cifra y su unidad nunca quedan en líneas distintas

it("dólares desde céntimos, redondeados, con o sin signo", () => {
  expect(formatearDolares(1_042_000)).toBe(`10.420${_}$`);
  expect(formatearDolares(20_000, true)).toBe(`+200${_}$`);
  expect(formatearDolares(-100_000, true)).toBe(`−1000${_}$`);
  expect(formatearDolares(0, true)).toBe(`0${_}$`);
});

it("% con dos decimales y signo", () => {
  expect(formatearPct(4.2)).toBe(`+4,20${_}%`);
  expect(formatearPct(-10)).toBe(`−10,00${_}%`);
});

it("el riesgo de cada operación, con coma", () => {
  expect(etiquetaRiesgo(0.25)).toBe(`0,25${_}%`);
  expect(etiquetaRiesgo(1)).toBe(`1${_}%`);
});
