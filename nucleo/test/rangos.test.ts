import { describe, expect, it } from "vitest";
import { type Cortes, CORTES, LEYENDAS, esLeyendable, rangoDe } from "../src/rangos";

const cortes: Cortes = { b: 1400, a: 1600 };   // W = 200, tramos de 66,67

describe("rangoDe", () => {
  it.each([
    [1500, "intermedio", 2],
    [1400, "intermedio", 3],
    [1399, "principiante", 1],
    [1150, "principiante", 3],
    [1600, "avanzado", 3],
    [2140, "maestro", 1],
    [2600, "maestro", 1],
  ])("%d es %s %d", (puntuacion, rango, division) => {
    expect(rangoDe(puntuacion, cortes)).toMatchObject({ rango, division });
  });

  it("recorre todos los tramos: III, II y I en cada rango", () => {
    // un punto dentro de cada tramo de 66,67, desde B − W
    const esperado = [
      ["principiante", 3], ["principiante", 2], ["principiante", 1],
      ["intermedio", 3], ["intermedio", 2], ["intermedio", 1],
      ["avanzado", 3], ["avanzado", 2], ["avanzado", 1],
      ["experto", 3], ["experto", 2], ["experto", 1],
      ["maestro", 3], ["maestro", 2], ["maestro", 1],
    ] as const;
    esperado.forEach(([rango, division], i) => {
      expect(rangoDe(1200 + (i + 0.5) * (200 / 3), cortes)).toMatchObject({ rango, division });
    });
  });

  it("los cortes de cada rango caen en B, A, A + W y A + 2W", () => {
    expect(rangoDe(1400, cortes).rango).toBe("intermedio");
    expect(rangoDe(1600, cortes).rango).toBe("avanzado");
    expect(rangoDe(1800, cortes).rango).toBe("experto");
    expect(rangoDe(1799.99, cortes).rango).toBe("avanzado");
    expect(rangoDe(2000, cortes).rango).toBe("maestro");
    expect(rangoDe(1999.99, cortes).rango).toBe("experto");
  });

  it("siguiente es la puntuación del próximo tramo, y null en Maestro I", () => {
    expect(rangoDe(1600, cortes).siguiente).toBeCloseTo(1666.67, 2);
    expect(rangoDe(1500, cortes).siguiente).toBeCloseTo(1533.33, 2);
    expect(rangoDe(1599, cortes).siguiente).toBe(1600);
    expect(rangoDe(1150, cortes).siguiente).toBeCloseTo(1266.67, 2);
    expect(rangoDe(2140, cortes).siguiente).toBeNull();
    expect(rangoDe(2600, cortes).siguiente).toBeNull();
  });

  it("con los CORTES reales, 1500 es Intermedio", () => {
    expect(rangoDe(1500).rango).toBe("intermedio");
    expect(CORTES.b).toBeLessThan(1500);
    expect(CORTES.a).toBeGreaterThan(1500);
  });
});

describe("esLeyendable", () => {
  it("solo Experto y Maestro", () => {
    expect(esLeyendable("experto")).toBe(true);
    expect(esLeyendable("maestro")).toBe(true);
    expect(esLeyendable("avanzado")).toBe(false);
    expect(esLeyendable("intermedio")).toBe(false);
    expect(esLeyendable("principiante")).toBe(false);
  });

  it("la Leyenda son los 10 primeros", () => {
    expect(LEYENDAS).toBe(10);
  });
});
