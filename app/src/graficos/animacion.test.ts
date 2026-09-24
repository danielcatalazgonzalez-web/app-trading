import { describe, expect, it } from "vitest";
import { pasosAnimacion } from "./animacion";

describe("animación del resultado", () => {
  it("siempre dura unos 3 segundos, sean 20 velas o 480", () => {
    expect(pasosAnimacion(20)).toEqual({ porPaso: 1, pasos: 20, intervalo: 150 });
    expect(pasosAnimacion(480)).toEqual({ porPaso: 3, pasos: 160, intervalo: 18.75 });
  });
  it("sin velas no hay animación", () => {
    expect(pasosAnimacion(0)).toEqual({ porPaso: 0, pasos: 0, intervalo: 0 });
  });
});
