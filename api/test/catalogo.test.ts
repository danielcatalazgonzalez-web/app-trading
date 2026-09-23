import { expect, it } from "vitest";
import { azarDe, filaDeCatalogo, valoresFila } from "../src/catalogo";

it("azarDe es fijo para cada id y cabe en 31 bits", () => {
  expect(azarDe("abcdefghijkm")).toBe(azarDe("abcdefghijkm"));
  expect(azarDe("abcdefghijkm")).not.toBe(azarDe("abcdefghijkn"));
  for (const id of ["aaaaaaaaaaaa", "zzzzzzzzzzzz", "234567892345"]) {
    expect(azarDe(id)).toBeGreaterThanOrEqual(0);
    expect(azarDe(id)).toBeLessThan(2 ** 31);
  }
});

it("azarDe reparte los ids de forma uniforme", () => {
  let suma = 0;
  for (let i = 0; i < 2000; i++) suma += azarDe(`id${i}`.padStart(12, "a"));
  const media = suma / 2000 / 2 ** 31;
  expect(media).toBeGreaterThan(0.45);
  expect(media).toBeLessThan(0.55);
});

it("filaDeCatalogo copia las etiquetas y marca la reserva", () => {
  const f = filaDeCatalogo("xauusd", "swing", {
    id: "abcdefghijkm", estrategia: "cruce_macd", direccion: "venta",
    etiquetas: { tendencia: "bajista", volatilidad: "alta", sesion: "asia", dificultad: "media",
                 puntos_dificultad: 1, indicadores: ["MACD"] },
  }, true);
  expect(f).toEqual({
    id: "abcdefghijkm", activo: "xauusd", estilo: "swing", estrategia: "cruce_macd", direccion: "venta",
    tendencia: "bajista", volatilidad: "alta", sesion: "asia", dificultad: "media",
    indicadores: '["MACD"]', reserva: 1, azar: azarDe("abcdefghijkm"),
  });
  expect(valoresFila(f)).toHaveLength(12);
});
