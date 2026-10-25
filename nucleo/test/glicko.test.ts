import { describe, expect, it } from "vitest";
import { type Glicko, MARGEN_MAXIMO, envejecer, glicko2 } from "../src/glicko";

const jugador: Glicko = { puntuacion: 1500, margen: 200, volatilidad: 0.06 };
const rival = (puntuacion: number, margen: number): Glicko => ({ puntuacion, margen, volatilidad: 0.06 });
const ESCALA = 173.7178;

describe("glicko2", () => {
  it("reproduce el ejemplo de Glickman (2013)", () => {
    const nuevo = glicko2(jugador, [
      { rival: rival(1400, 30), resultado: 1 },
      { rival: rival(1550, 100), resultado: 0 },
      { rival: rival(1700, 300), resultado: 0 },
    ]);
    expect(Math.abs(nuevo.puntuacion - 1464.06)).toBeLessThan(0.01);
    expect(Math.abs(nuevo.margen - 151.52)).toBeLessThan(0.01);
    expect(Math.abs(nuevo.volatilidad - 0.05999)).toBeLessThan(0.00001);
  });

  it("sin partidas solo crece el margen", () => {
    const nuevo = glicko2(jugador, []);
    expect(nuevo.puntuacion).toBe(1500);
    expect(nuevo.volatilidad).toBe(0.06);
    expect(nuevo.margen).toBeCloseTo(Math.sqrt(200 ** 2 + (0.06 * ESCALA) ** 2), 6);
    expect(nuevo.margen).toBeCloseTo(200.27, 2);
  });

  it("el peso multiplica la aportación de la partida", () => {
    const rivalIgual = rival(1500, 100);
    const con = (peso?: number) => glicko2(jugador, [{ rival: rivalIgual, resultado: 1, peso }]);
    const sinPeso = con(), uno = con(1), dos = con(2);
    expect(sinPeso).toEqual(uno);
    expect(dos.puntuacion - 1500).toBeGreaterThan(uno.puntuacion - 1500);
    expect(uno.puntuacion).toBeGreaterThan(1500);
    expect(dos.margen).toBeLessThan(uno.margen);
  });

  it("con peso 0 no cambia nada salvo el margen", () => {
    const nuevo = glicko2(jugador, [{ rival: rival(1400, 30), resultado: 1, peso: 0 }]);
    expect(nuevo.puntuacion).toBe(1500);
    expect(nuevo.volatilidad).toBe(0.06);
    expect(nuevo.margen).toBeCloseTo(Math.sqrt(200 ** 2 + (0.06 * ESCALA) ** 2), 6);
  });

  it("una partida de peso 0 no cuenta junto a otras", () => {
    const una = glicko2(jugador, [{ rival: rival(1400, 30), resultado: 1 }]);
    const conCero = glicko2(jugador, [{ rival: rival(1400, 30), resultado: 1 }, { rival: rival(1800, 50), resultado: 0, peso: 0 }]);
    expect(conCero).toEqual(una);
  });

  it("el margen nunca pasa del máximo", () => {
    const nuevo = glicko2({ puntuacion: 1500, margen: MARGEN_MAXIMO, volatilidad: 0.06 }, []);
    expect(nuevo.margen).toBe(MARGEN_MAXIMO);
  });
});

describe("envejecer", () => {
  it("0 días no cambia nada", () => {
    expect(envejecer(jugador, 0)).toEqual(jugador);
  });

  it("el margen crece con los días sin pasar del máximo", () => {
    const sesenta = envejecer(jugador, 60);
    expect(sesenta.margen).toBeCloseTo(Math.sqrt(200 ** 2 + 60 * (0.06 * ESCALA) ** 2), 6);
    expect(sesenta.puntuacion).toBe(1500);
    expect(sesenta.volatilidad).toBe(0.06);
    expect(envejecer({ ...jugador, margen: 340 }, 1000).margen).toBe(350);
  });
});
