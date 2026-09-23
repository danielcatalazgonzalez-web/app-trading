import { describe, expect, it } from "vitest";
import { crearAleatorio } from "../src/aleatorio";
import { type Operacion2, pNivel2, veredictoNivel2 } from "../src/estadistica";

const op = (eleccion: Operacion2["eleccion"], rCompra: number, rVenta: number): Operacion2 => ({ eleccion, rCompra, rVenta });
const repetir = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

function pExacto(ops: Operacion2[], sumaUsuario: number): number {
  let alcanzan = 0;
  const total = 2 ** ops.length;
  for (let mascara = 0; mascara < total; mascara++) {
    let s = 0;
    ops.forEach((o, i) => { s += (mascara >> i) & 1 ? o.rCompra : o.rVenta; });
    if (s >= sumaUsuario - 1e-9) alcanzan++;
  }
  return alcanzan / total;
}

describe("veredicto de nivel 2", () => {
  it("con menos de 30 decisiones o de 10 operaciones no hay veredicto", () => {
    expect(veredictoNivel2(repetir(29, op("compra", 1.5, -1))).estado).toBe("datos_insuficientes");
    const pocas = [...repetir(9, op("compra", 1.5, -1)), ...repetir(31, op(null, 1.5, -1))];
    expect(veredictoNivel2(pocas)).toEqual({ estado: "datos_insuficientes", ventaja: null, p: null, n: 40, operaciones: 9 });
  });

  it("elegir siempre el lado ganador es ventaja sólida", () => {
    const v = veredictoNivel2(repetir(30, op("compra", 1.5, -1)));
    expect(v.estado).toBe("verde");
    expect(v.ventaja).toBeCloseTo(1.25);
    expect(v.operaciones).toBe(30);
  });

  it("elegir siempre el lado perdedor es rojo", () => {
    expect(veredictoNivel2(repetir(30, op("venta", 1.5, -1))).estado).toBe("rojo");
  });

  it("si los dos lados dan lo mismo no hay ventaja posible", () => {
    const v = veredictoNivel2(repetir(30, op("compra", -1, -1)));
    expect(v.ventaja).toBe(0);
    expect(v.p).toBe(1);
    expect(v.estado).toBe("rojo");
  });
});

describe("probabilidad de que sea suerte (nivel 2)", () => {
  it("coincide con el cálculo exacto en casos pequeños", () => {
    const azar = crearAleatorio(13);
    for (let caso = 0; caso < 20; caso++) {
      const ops = Array.from({ length: 8 }, () =>
        op(azar() < 0.5 ? "compra" : "venta", azar() < 0.45 ? 1.5 : -1, azar() < 0.45 ? 1.2 : -1));
      const sumaUsuario = ops.reduce((a, o) => a + (o.eleccion === "compra" ? o.rCompra : o.rVenta), 0);
      expect(Math.abs(pNivel2(ops, sumaUsuario) - pExacto(ops, sumaUsuario))).toBeLessThan(0.015);
    }
  });
});

describe("calibración con jugadores simulados (1.000 exámenes de 60 setups)", () => {
  const setup = (azar: () => number): [number, number] => {
    const u = azar();
    if (u < 0.4) return [1.5, -1];   // gana la compra
    if (u < 0.8) return [-1, 1.5];   // gana la venta
    return [-1, -1];                 // pierden las dos
  };

  it("quien elige al azar sale verde como mucho en el 6 %", () => {
    const azar = crearAleatorio(3031);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = Array.from({ length: 60 }, () => {
        const [c, v] = setup(azar);
        return op(azar() < 0.5 ? "compra" : "venta", c, v);
      });
      if (veredictoNivel2(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeLessThanOrEqual(0.06);
  });

  it("quien conoce el resultado sale verde en el 99 % o más", () => {
    const azar = crearAleatorio(3032);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = Array.from({ length: 60 }, () => {
        const [c, v] = setup(azar);
        return op(c > 0 ? "compra" : v > 0 ? "venta" : null, c, v);
      });
      if (veredictoNivel2(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeGreaterThanOrEqual(0.99);
  });
});
