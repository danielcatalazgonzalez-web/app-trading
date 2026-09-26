import { describe, expect, it } from "vitest";
import { crearAleatorio } from "../src/aleatorio";
import { REPETICIONES, UMBRALES_EXAMEN, UMBRALES_MAPA, pNivel1, semaforo, veredictoNivel1 } from "../src/estadistica";

const d = (entro: boolean, r: number) => ({ entro, r });
const repetir = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

/** p exacto: proporción de subconjuntos de tamaño k cuya suma iguala o supera la del usuario. */
function pExacto(rs: number[], k: number, sumaUsuario: number): number {
  let total = 0;
  let alcanzan = 0;
  const recorrer = (inicio: number, elegidos: number, suma: number) => {
    if (elegidos === k) {
      total++;
      if (suma >= sumaUsuario - 1e-9) alcanzan++;
      return;
    }
    for (let i = inicio; i <= rs.length - (k - elegidos); i++) recorrer(i + 1, elegidos + 1, suma + rs[i]);
  };
  recorrer(0, 0, 0);
  return alcanzan / total;
}

describe("veredicto de nivel 1", () => {
  it("con menos de 30 decisiones no hay veredicto", () => {
    const v = veredictoNivel1([...repetir(15, d(true, 1.5)), ...repetir(14, d(false, -1))]);
    expect(v).toEqual({ estado: "datos_insuficientes", ventaja: null, p: null, n: 29, operaciones: 15 });
  });

  it("si entró en todo o en nada, no ha filtrado", () => {
    expect(veredictoNivel1(repetir(40, d(true, 1.5))).estado).toBe("sin_filtrar");
    expect(veredictoNivel1(repetir(40, d(false, 1.5))).estado).toBe("sin_filtrar");
  });

  it("con menos de 10 operaciones no hay veredicto", () => {
    const v = veredictoNivel1([...repetir(9, d(true, 1.5)), ...repetir(31, d(false, -1))]);
    expect(v.estado).toBe("datos_insuficientes");
  });

  it("elegir justo los ganadores es ventaja sólida", () => {
    const v = veredictoNivel1([...repetir(15, d(true, 1.5)), ...repetir(15, d(false, -1))]);
    expect(v.estado).toBe("verde");
    expect(v.ventaja).toBeCloseTo(1.25);
    expect(v.p).toBeLessThan(0.001);
    expect(v.operaciones).toBe(15);
  });

  it("elegir justo los perdedores es rojo", () => {
    const v = veredictoNivel1([...repetir(15, d(false, 1.5)), ...repetir(15, d(true, -1))]);
    expect(v.estado).toBe("rojo");
    expect(v.ventaja).toBeLessThan(0);
  });

  it("es reproducible: las mismas decisiones dan el mismo p", () => {
    const azar = crearAleatorio(5);
    const ds = Array.from({ length: 50 }, () => d(azar() < 0.5, azar() < 0.45 ? 1.5 : -1));
    expect(veredictoNivel1(ds).p).toBe(veredictoNivel1(ds).p);
  });
});

describe("probabilidad de que sea suerte (nivel 1)", () => {
  it("coincide con el cálculo exacto en casos pequeños", () => {
    const azar = crearAleatorio(11);
    for (let caso = 0; caso < 20; caso++) {
      const n = 8 + Math.floor(azar() * 5);
      const k = 2 + Math.floor(azar() * (n - 3));
      const rs = Array.from({ length: n }, () => (azar() < 0.45 ? 1.5 : -1) + Math.round(azar() * 10) / 100);
      const sumaUsuario = rs.slice(0, k).reduce((a, b) => a + b, 0);
      expect(Math.abs(pNivel1(rs, k, sumaUsuario) - pExacto(rs, k, sumaUsuario))).toBeLessThan(0.015);
    }
  });

  it("también cuando entra en casi todos (se sortea el complemento)", () => {
    const rs = [1.5, -1, 1.5, -1, -1, 1.2, 1.5, -1, -1, 1.5, -1, 1.2];
    const k = 10;
    const sumaUsuario = rs.slice(0, k).reduce((a, b) => a + b, 0);
    expect(Math.abs(pNivel1(rs, k, sumaUsuario) - pExacto(rs, k, sumaUsuario))).toBeLessThan(0.015);
  });
});

describe("calibración con jugadores simulados (1.000 exámenes de 60 setups)", () => {
  const examen = (azar: () => number) => Array.from({ length: 60 }, () => (azar() < 0.45 ? 1.5 : -1));

  it("quien responde al azar sale verde como mucho en el 6 %", () => {
    const azar = crearAleatorio(2024);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = examen(azar).map((r) => d(azar() < 0.5, r));
      if (veredictoNivel1(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeLessThanOrEqual(0.06);
  });

  it("quien conoce el resultado sale verde en el 99 % o más", () => {
    const azar = crearAleatorio(2025);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = examen(azar).map((r) => d(r > 0, r));
      if (veredictoNivel1(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeGreaterThanOrEqual(0.99);
  });
});

describe("umbrales configurables (mapa de tu ojo)", () => {
  it("20 decisiones bastan con los umbrales del mapa, y el verde exige p < 0,01", () => {
    const ds = Array.from({ length: 20 }, (_, i) => d(i < 10, i < 10 ? 1.5 : -1));
    expect(veredictoNivel1(ds).estado).toBe("datos_insuficientes");
    expect(veredictoNivel1(ds, REPETICIONES, UMBRALES_MAPA).estado).not.toBe("datos_insuficientes");
    expect(semaforo(0.3, 0.02, 0.01)).toBe("amarillo");
    expect(semaforo(0.3, 0.02)).toBe("verde");
    expect(UMBRALES_EXAMEN).toEqual({ minDecisiones: 30, minOperaciones: 10, pVerde: 0.05 });
  });
});
