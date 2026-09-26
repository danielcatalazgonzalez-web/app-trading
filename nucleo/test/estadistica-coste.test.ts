import { describe, expect, it } from "vitest";
import { crearAleatorio, mulberry32 } from "../src/aleatorio";
import { SEMILLA, type Operacion2, pNivel1, pNivel2 } from "../src/estadistica";

// El método de la spec (§4.10) tal cual: mulberry32 número a número. La versión de producción tiene que dar
// exactamente la misma p, pero gastando mucha menos CPU (el cierre de un examen tiene 10 ms en el Worker).
const TOLERANCIA = 1e-9;

function pNivel1Referencia(rs: number[], k: number, sumaUsuario: number, repeticiones: number): number {
  const n = rs.length;
  const total = rs.reduce((a, b) => a + b, 0);
  const m = Math.min(k, n - k);
  const valores = Float64Array.from(rs);
  const siguiente = mulberry32(SEMILLA);
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) {
    let s = 0;
    for (let j = 0; j < m; j++) {
      const x = j + Math.floor((siguiente() / 4294967296) * (n - j));
      const t = valores[j];
      valores[j] = valores[x];
      valores[x] = t;
      s += valores[j];
    }
    if ((m !== k ? total - s : s) >= sumaUsuario - TOLERANCIA) alcanzan++;
  }
  return alcanzan / repeticiones;
}

function pNivel2Referencia(ops: Operacion2[], sumaUsuario: number, repeticiones: number): number {
  const siguiente = mulberry32(SEMILLA);
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) {
    let s = 0;
    let bits = 0;
    for (let j = 0; j < ops.length; j++) {
      if ((j & 31) === 0) bits = siguiente();
      s += bits & 1 ? ops[j].rCompra : ops[j].rVenta;
      bits >>>= 1;
    }
    if (s >= sumaUsuario - TOLERANCIA) alcanzan++;
  }
  return alcanzan / repeticiones;
}

const azar = crearAleatorio(99);
const entero = (a: number, b: number) => a + Math.floor(azar() * (b - a + 1));
const r2 = () => Math.round((azar() * 5 - 1.5) * 100) / 100;   // r con dos decimales, como las de los setups

describe("coste del veredicto: misma p que el método de referencia", () => {
  it("nivel 1: 300 casos al azar (n de 20 a 100, cualquier k)", () => {
    for (let c = 0; c < 300; c++) {
      const rs = Array.from({ length: entero(20, 100) }, r2);
      const k = entero(1, rs.length - 1);
      const suma = rs.slice(0, k).reduce((a, b) => a + b, 0);   // unos elegidos cualesquiera: los empates cuentan
      expect(pNivel1(rs, k, suma, 400)).toBe(pNivel1Referencia(rs, k, suma, 400));
    }
  });

  it("nivel 2: 300 casos al azar (de 1 a 100 operaciones, múltiplos de 8 o no)", () => {
    for (let c = 0; c < 300; c++) {
      const ops: Operacion2[] = Array.from({ length: entero(1, 100) }, () => ({ eleccion: "compra", rCompra: r2(), rVenta: r2() }));
      const suma = ops.reduce((a, o, i) => a + (i % 3 ? o.rCompra : o.rVenta), 0);
      expect(pNivel2(ops, suma, 400)).toBe(pNivel2Referencia(ops, suma, 400));
    }
  });
});

describe("coste del veredicto: un examen de 100", () => {
  it("cuesta menos del 60 % que el método de referencia (nivel 1 con k = 50 y nivel 2 con 100 operaciones)", () => {
    const rs = Array.from({ length: 100 }, (_, i) => (i % 3 ? 1.2 : -1) + i / 1000);
    const ops: Operacion2[] = Array.from({ length: 100 }, (_, i) => ({ eleccion: "compra", rCompra: i % 3 ? 1.5 : -1, rVenta: i % 3 ? -1 : 1.5 }));
    const tiempo = (f: () => void) => {
      const a = performance.now();
      f();
      return performance.now() - a;
    };
    const nuevo: number[] = [];
    const referencia: number[] = [];
    for (let v = 0; v < 9; v++) {   // alternadas, para que la carga del equipo afecte a las dos por igual
      nuevo.push(tiempo(() => { pNivel1(rs, 50, 40); pNivel2(ops, 30); }));
      referencia.push(tiempo(() => { pNivel1Referencia(rs, 50, 40, 10_000); pNivel2Referencia(ops, 30, 10_000); }));
    }
    const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    expect(mediana(nuevo)).toBeLessThan(0.6 * mediana(referencia));
  }, 30_000);
});
