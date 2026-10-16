import { describe, expect, it } from "vitest";
import type { ResultadoSetup } from "./api/tipos";
import { costeSpreadR, tonoDelResultado, vistaResultado } from "./resultado";

const _ = "\u00a0";   // el espacio que no se parte entre la cifra y su unidad

const res = (direccion: "compra" | "venta" = "compra") => ({
  id: "x", direccion, velas: {},
  compra: { r: 1.47, toca: "objetivo", minutos: 47 },
  venta: { r: -1.03, toca: "stop", minutos: 12 },
}) as unknown as ResultadoSetup;

describe("coste del spread en R (la fábrica lo descuenta de cada resultado)", () => {
  const lados = (compra: [number, string], venta: [number, string]) => ({
    id: "x", direccion: "compra", velas: {},
    compra: { r: compra[0], toca: compra[1], minutos: 10 }, venta: { r: venta[0], toca: venta[1], minutos: 10 },
  }) as unknown as ResultadoSetup;
  const antes = { stop: 2.6, objetivo: 3.9 };   // objetivo / stop = 1,5

  it("si un lado tocó el stop: lo que pierde de más sobre −1 R", () => {
    expect(costeSpreadR(antes, lados([-1.62, "stop"], [0.88, "objetivo"]))).toBeCloseTo(0.62);
  });
  it("si tocó el objetivo: lo que le falta para objetivo / stop", () => {
    expect(costeSpreadR(antes, lados([1.3, "objetivo"], [-1.2, "stop"]))).toBeCloseTo(0.2);
  });
  it("si un lado acabó por tiempo, sale del otro (el spread es el mismo en los dos lados)", () => {
    expect(costeSpreadR(antes, lados([0.4, "tiempo"], [-1.62, "stop"]))).toBeCloseTo(0.62);
  });
  it("si los dos acabaron por tiempo, no se puede saber", () => {
    expect(costeSpreadR(antes, lados([0.4, "tiempo"], [-0.6, "tiempo"]))).toBeNull();
  });
});

describe("vista del resultado", () => {
  it("con euros, el spread que incluye el resultado, en euros (negativo); sin euros, nada", () => {
    expect(vistaResultado(1, "entraria", res(), 100, 0.62).spread).toBeCloseTo(-62);
    expect(vistaResultado(1, "entraria", res(), null, 0.62).spread).toBeNull();
    expect(vistaResultado(1, "entraria", res(), 100, null).spread).toBeNull();
    expect(vistaResultado(1, "entraria", res(), 100, 0).spread).toBeNull();
  });
  it("nivel 1, entró: la R del setup cuenta como operación", () => {
    expect(vistaResultado(1, "entraria", res())).toMatchObject({ lado: "compra", r: 1.47, operado: true, titular: `Tocó el objetivo en 47${_}min`, frase: null });
  });
  it("nivel 1, no entró: «te has perdido» o «te has librado»", () => {
    expect(vistaResultado(1, "no_entraria", res()).frase).toBe(`Te has perdido +1,47${_}R`);
    expect(vistaResultado(1, "dudo", res("venta"))).toMatchObject({ operado: false, frase: `Te has librado de −1,03${_}R`, titular: `Tocó el stop en 12${_}min` });
  });
  it("nivel 2: el lado elegido, y hacia dónde iba la estrategia", () => {
    expect(vistaResultado(2, "venta", res("compra"))).toMatchObject({ lado: "venta", r: -1.03, operado: true, frase: "La estrategia compraba" });
  });
  it("con los euros de 1 R (1 lote), el resultado y las frases van en euros y R", () => {
    expect(vistaResultado(1, "entraria", res(), 100).importe).toBeCloseTo(147);
    expect(vistaResultado(1, "no_entraria", res(), 100).frase).toBe(`Te has perdido +147${_}€ (+1,47${_}R)`);
    expect(vistaResultado(1, "dudo", res("venta"), 100).frase).toBe(`Te has librado de −103${_}€ (−1,03${_}R)`);
    expect(vistaResultado(2, "no_operar", res(), 100).frase).toBe(`Comprar habría dado +147${_}€ (+1,47${_}R); vender, −103${_}€ (−1,03${_}R)`);
    expect(vistaResultado(1, "entraria", res()).importe).toBeNull();
  });
  it("nivel 2, no operar: lo que habría dado cada lado", () => {
    expect(vistaResultado(2, "no_operar", res()).frase).toBe(`Comprar habría dado +1,47${_}R; vender, −1,03${_}R`);
  });
});

describe("el latido del borde: rojo o verde según lo que es para el usuario", () => {
  const conToque = (compra: [number, string]) => ({ ...res(), compra: { r: compra[0], toca: compra[1], minutos: 10 } }) as unknown as ResultadoSetup;
  it("entró: verde si ganó, rojo si perdió; fuerte, porque se jugaba algo", () => {
    expect(tonoDelResultado(vistaResultado(1, "entraria", conToque([1.47, "objetivo"])))).toEqual({ bueno: true, fuerte: true });
    expect(tonoDelResultado(vistaResultado(1, "entraria", conToque([-1.03, "stop"])))).toEqual({ bueno: false, fuerte: true });
  });
  it("no entró o dudó: verde si se libró del stop, rojo si se perdió el objetivo; suave", () => {
    expect(tonoDelResultado(vistaResultado(1, "no_entraria", conToque([-1.03, "stop"])))).toEqual({ bueno: true, fuerte: false });
    expect(tonoDelResultado(vistaResultado(1, "dudo", conToque([1.47, "objetivo"])))).toEqual({ bueno: false, fuerte: false });
  });
  it("sin toque (se cerró por tiempo) o en tablas: no late", () => {
    expect(tonoDelResultado(vistaResultado(1, "entraria", conToque([0.4, "tiempo"])))).toBeNull();
    expect(tonoDelResultado(vistaResultado(1, "entraria", conToque([0, "objetivo"])))).toBeNull();
  });
});
