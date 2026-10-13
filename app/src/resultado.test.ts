import { describe, expect, it } from "vitest";
import type { ResultadoSetup } from "./api/tipos";
import { vistaResultado } from "./resultado";

const res = (direccion: "compra" | "venta" = "compra") => ({
  id: "x", direccion, velas: {},
  compra: { r: 1.47, toca: "objetivo", minutos: 47 },
  venta: { r: -1.03, toca: "stop", minutos: 12 },
}) as unknown as ResultadoSetup;

describe("vista del resultado", () => {
  it("nivel 1, entró: la R del setup cuenta como operación", () => {
    expect(vistaResultado(1, "entraria", res())).toMatchObject({ lado: "compra", r: 1.47, operado: true, titular: "Tocó el objetivo en 47 min", frase: null });
  });
  it("nivel 1, no entró: «te has perdido» o «te has librado»", () => {
    expect(vistaResultado(1, "no_entraria", res()).frase).toBe("Te has perdido +1,47 R");
    expect(vistaResultado(1, "dudo", res("venta"))).toMatchObject({ operado: false, frase: "Te has librado de −1,03 R", titular: "Tocó el stop en 12 min" });
  });
  it("nivel 2: el lado elegido, y hacia dónde iba la estrategia", () => {
    expect(vistaResultado(2, "venta", res("compra"))).toMatchObject({ lado: "venta", r: -1.03, operado: true, frase: "La estrategia compraba" });
  });
  it("con los euros de 1 R (1 lote), el resultado y las frases van en euros y R", () => {
    expect(vistaResultado(1, "entraria", res(), 100).euros).toBeCloseTo(147);
    expect(vistaResultado(1, "no_entraria", res(), 100).frase).toBe("Te has perdido +147 € (+1,47 R)");
    expect(vistaResultado(1, "dudo", res("venta"), 100).frase).toBe("Te has librado de −103 € (−1,03 R)");
    expect(vistaResultado(2, "no_operar", res(), 100).frase).toBe("Comprar habría dado +147 € (+1,47 R); vender, −103 € (−1,03 R)");
    expect(vistaResultado(1, "entraria", res()).euros).toBeNull();
  });
  it("nivel 2, no operar: lo que habría dado cada lado", () => {
    expect(vistaResultado(2, "no_operar", res()).frase).toBe("Comprar habría dado +1,47 R; vender, −1,03 R");
  });
});
