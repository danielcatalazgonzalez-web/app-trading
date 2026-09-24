import { expect, it } from "vitest";
import { crearAleatorio, mulberry32 } from "../src/aleatorio";

it("la misma semilla da la misma secuencia", () => {
  const a = crearAleatorio(7);
  const b = crearAleatorio(7);
  expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
});

it("semillas distintas dan secuencias distintas", () => {
  const a = crearAleatorio(7);
  const b = crearAleatorio(8);
  expect(Array.from({ length: 5 }, a)).not.toEqual(Array.from({ length: 5 }, b));
});

it("los valores están en [0, 1) y su media ronda 0,5", () => {
  const azar = crearAleatorio(1);
  let minimo = 1, maximo = 0, suma = 0;
  for (let i = 0; i < 100_000; i++) {
    const x = azar();
    minimo = Math.min(minimo, x);
    maximo = Math.max(maximo, x);
    suma += x;
  }
  expect(minimo).toBeGreaterThanOrEqual(0);
  expect(maximo).toBeLessThan(1);
  expect(suma / 100_000).toBeGreaterThan(0.49);
  expect(suma / 100_000).toBeLessThan(0.51);
});

it("mulberry32 da enteros de 32 bits sin signo", () => {
  const siguiente = mulberry32(3);
  for (let i = 0; i < 1000; i++) {
    const x = siguiente();
    expect(Number.isInteger(x) && x >= 0 && x < 2 ** 32).toBe(true);
  }
});
