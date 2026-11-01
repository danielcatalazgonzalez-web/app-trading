import { describe, expect, it } from "vitest";
import { cifraAzar, insigniaDe, medallasDe, rDe, reiniciar } from "../src/competir";

describe("reiniciar", () => {
  it("la puntuación recorre la mitad del camino hasta 1.500 y el margen sube a 200 si estaba por debajo", () => {
    expect(reiniciar({ puntuacion: 2200, margen: 60, volatilidad: 0.06 })).toEqual({ puntuacion: 1850, margen: 200, volatilidad: 0.06 });
    expect(reiniciar({ puntuacion: 1300, margen: 60, volatilidad: 0.06 }).puntuacion).toBe(1400);
  });
  it("un margen ya mayor se queda como estaba", () => {
    expect(reiniciar({ puntuacion: 1500, margen: 300, volatilidad: 0.06 }).margen).toBe(300);
  });
});

describe("rDe", () => {
  it("comprar suma la R de la compra, vender la de la venta y lo demás 0", () => {
    expect(rDe("compra", 1.5, -1)).toBe(1.5);
    expect(rDe("venta", 1.5, -1)).toBe(-1);
    expect(rDe("no_operar", 1.5, -1)).toBe(0);
    expect(rDe("sin_respuesta", 1.5, -1)).toBe(0);
  });
});

describe("cifraAzar", () => {
  it("lo que saca de media quien elige al azar entre comprar, vender y no operar, con 2 decimales", () => {
    expect(cifraAzar([{ rCompra: 1.5, rVenta: -1 }, { rCompra: -1, rVenta: -1 }])).toBe(-0.5);
    expect(cifraAzar([{ rCompra: 1, rVenta: 0 }])).toBe(0.33);
    expect(cifraAzar([])).toBe(0);
  });
});

describe("insigniaDe", () => {
  it("el rango y la división de la puntuación más alta de la temporada", () => {
    expect(insigniaDe(1850)).toEqual({ rango: "avanzado", division: 1 });
    expect(insigniaDe(2200)).toEqual({ rango: "maestro", division: 3 });
  });
});

describe("medallasDe", () => {
  it("los 3 primeros que superan al azar, y solo ellos", () => {
    expect(medallasDe([9.8, 8.1, 7, 6], 0.6)).toEqual([1, 2, 3]);
    expect(medallasDe([9.8, 0.5, 0.2], 0.6)).toEqual([1]);
  });
  it("igualar al azar no da medalla, y sin nadie no hay medallas", () => {
    expect(medallasDe([0.6], 0.6)).toEqual([]);
    expect(medallasDe([], 0)).toEqual([]);
  });
});
