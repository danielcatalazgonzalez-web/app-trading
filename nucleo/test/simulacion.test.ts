import { beforeAll, describe, expect, it } from "vitest";
import { crearAleatorio } from "../src/aleatorio";
import type { Dificultad } from "../src/puntuacion";
import { type Cortes, rangoDe } from "../src/rangos";
import {
  type InformeSimulacion, type Poblacion, type SetupSimulado, type TipoJugador,
  claveTipo, cortesDe, frecuenciasDe, percentilDe, poblacionLanzamiento, simular,
} from "../src/simulacion";

const DIFICULTADES: Dificultad[] = ["facil", "media", "dificil"];

/**
 * Catálogo sintético: en el nivel 2, 40 % gana la compra, 40 % la venta y 20 % ninguna. La estrategia va hacia el
 * lado ganador la mitad de las veces, así que en el nivel 1 gana el 40 %.
 */
function catalogo(n: number, semilla: number): SetupSimulado[] {
  const azar = crearAleatorio(semilla);
  return Array.from({ length: n }, (_, i) => {
    const x = azar();
    const clase = x < 0.4 ? "compra" : x < 0.8 ? "venta" : "ninguna";
    return {
      id: `s${i}`,
      dificultad: DIFICULTADES[Math.floor(azar() * 3)],
      direccion: azar() < 0.5 ? "compra" : "venta",
      rCompra: clase === "compra" ? 1.5 : -1,
      rVenta: clase === "venta" ? 1.5 : -1,
    };
  });
}

const veces = (n: number, t: TipoJugador): TipoJugador[] => Array.from({ length: n }, () => t);
const cuantos = (p: Poblacion, clave: string) => p.jugadores.filter((t) => claveTipo(t) === clave).length;

const setups = catalogo(20_000, 11);

/** 300 jugadores en las proporciones del lanzamiento. */
const poblacion: Poblacion = {
  jugadores: [
    ...veces(75, { tipo: "azar", nivel: 1 }), ...veces(75, { tipo: "azar", nivel: 2 }),
    ...veces(30, { tipo: "siempre_no", nivel: 1 }), ...veces(30, { tipo: "siempre_si", nivel: 1 }),
    ...([5, 10, 20] as const).flatMap((puntos) =>
      ([1, 2] as const).flatMap((nivel) => veces(15, { tipo: "ventaja", puntos, nivel }))),
  ],
  decisiones: 1000,
  puntosDeControl: [100, 300, 1000],
};

describe("frecuenciasDe", () => {
  it("recupera las frecuencias del catálogo", () => {
    const f = frecuenciasDe(setups);
    expect(Math.abs(f[1].gana - 0.4)).toBeLessThan(0.01);
    expect(Math.abs(f[1].pierde - 0.6)).toBeLessThan(0.01);
    expect(Math.abs(f[2].compra - 0.4)).toBeLessThan(0.01);
    expect(Math.abs(f[2].venta - 0.4)).toBeLessThan(0.01);
    expect(Math.abs(f[2].ninguna - 0.2)).toBeLessThan(0.01);
  });

  it("redondea a 3 decimales y cada nivel suma 1", () => {
    // un setup de cada clase del nivel 2: 0,333 × 3 = 0,999, y la clase mayor se lleva la milésima que falta
    const tres: SetupSimulado[] = [
      { id: "c", dificultad: "media", direccion: "compra", rCompra: 1, rVenta: -1 },
      { id: "v", dificultad: "media", direccion: "compra", rCompra: -1, rVenta: 1 },
      { id: "n", dificultad: "media", direccion: "compra", rCompra: -1, rVenta: -1 },
    ];
    const f = frecuenciasDe(tres);
    for (const nivel of [f[1], f[2]]) {
      const valores = Object.values(nivel);
      for (const v of valores) expect(Math.round(v * 1000)).toBeCloseTo(v * 1000, 9);
      expect(Math.round(valores.reduce((a, b) => a + b, 0) * 1000)).toBe(1000);
    }
    expect(f[1]).toEqual({ gana: 0.333, pierde: 0.667 });
    expect(Object.values(f[2]).sort()).toEqual([0.333, 0.333, 0.334]);
  });

  it("una R de 0 es «pierde» en el nivel 1 y «ninguna» en el nivel 2, como claseDe", () => {
    const f = frecuenciasDe([
      { id: "cero", dificultad: "media", direccion: "compra", rCompra: 0, rVenta: 0 },
      { id: "gana", dificultad: "media", direccion: "compra", rCompra: 2, rVenta: -1 },
    ]);
    expect(f[1]).toEqual({ gana: 0.5, pierde: 0.5 });
    expect(f[2]).toEqual({ compra: 0.5, venta: 0, ninguna: 0.5 });
  });
});

describe("percentilDe", () => {
  it("interpola entre los valores ordenados", () => {
    expect(percentilDe([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(percentilDe([10, 0], 0.95)).toBeCloseTo(9.5, 10);
    expect(percentilDe([7], 0.05)).toBe(7);
    expect(percentilDe([1, 2, 3], 0)).toBe(1);
    expect(percentilDe([1, 2, 3], 1)).toBe(3);
  });

  it("no cambia el orden de lo que recibe", () => {
    const valores = [3, 1, 2];
    percentilDe(valores, 0.5);
    expect(valores).toEqual([3, 1, 2]);
  });
});

describe("cortesDe", () => {
  // 101 valores de x a x + 100 (o de 2 en 2): el p95 cae en el 96.º y el p5 en el 6.º
  const tira = (desde: number, paso = 1) => Array.from({ length: 101 }, (_, i) => desde + paso * i);

  it("A es el mayor p95 de los que no tienen ventaja en los puntos de control, y B el menor p5, redondeados hacia fuera", () => {
    const informe: InformeSimulacion = {
      porTipo: {
        "azar n1": { 100: tira(1400.3), 300: tira(1300.6, 2) },   // p95 1495,3 y 1490,6; p5 1405,3 y 1310,6
        "azar n2": { 100: tira(1450.4) },                          // p95 1545,4; p5 1455,4
        "siempre_si n1": { 1000: tira(1460.2) },                   // p95 1555,2: el mayor, A = 1556
        "siempre_no n1": { 100: tira(1290.7) },                    // p5 1295,7: el menor, B = 1295
        "ventaja 20 n1": { 100: tira(1900) },                      // no cuenta
      },
      frecuencias: { 1: { gana: 0.4, pierde: 0.6 }, 2: { compra: 0.4, venta: 0.4, ninguna: 0.2 } },
    };
    expect(cortesDe(informe)).toEqual({ a: 1556, b: 1295 });
  });

  it("sin jugadores sin ventaja no hay cortes", () => {
    expect(() => cortesDe({ porTipo: { "ventaja 5 n1": { 100: [1500] } }, frecuencias: frecuenciasDe(setups) })).toThrow();
  });
});

describe("poblacionLanzamiento", () => {
  it("2.000 jugadores: 500 al azar de cada nivel, 200 de cada «siempre» y 100 de cada ventaja y nivel", () => {
    const p = poblacionLanzamiento();
    expect(p.jugadores).toHaveLength(2000);
    expect(cuantos(p, "azar n1")).toBe(500);
    expect(cuantos(p, "azar n2")).toBe(500);
    expect(cuantos(p, "siempre_no n1")).toBe(200);
    expect(cuantos(p, "siempre_si n1")).toBe(200);
    for (const puntos of [5, 10, 20]) for (const nivel of [1, 2]) expect(cuantos(p, `ventaja ${puntos} n${nivel}`)).toBe(100);
    expect(p.decisiones).toBe(1000);
    expect(p.puntosDeControl).toEqual([100, 300, 1000]);
  });
});

describe("simular", () => {
  let informe: InformeSimulacion;
  let cortes: Cortes;
  beforeAll(() => {
    informe = simular(setups, poblacion, 20261025);
    cortes = cortesDe(informe);
  });

  /** Qué parte de las puntuaciones queda en Intermedio o por debajo. */
  const hastaIntermedio = (puntuaciones: number[]) =>
    puntuaciones.filter((p) => ["principiante", "intermedio"].includes(rangoDe(p, cortes).rango)).length / puntuaciones.length;

  it("apunta la puntuación de cada jugador en cada punto de control, con las frecuencias del catálogo", () => {
    expect(Object.keys(informe.porTipo).sort()).toEqual([
      "azar n1", "azar n2", "siempre_no n1", "siempre_si n1",
      "ventaja 10 n1", "ventaja 10 n2", "ventaja 20 n1", "ventaja 20 n2", "ventaja 5 n1", "ventaja 5 n2",
    ]);
    for (const control of [100, 300, 1000]) {
      expect(informe.porTipo["azar n1"][control]).toHaveLength(75);
      expect(informe.porTipo["siempre_si n1"][control]).toHaveLength(30);
      expect(informe.porTipo["ventaja 20 n2"][control]).toHaveLength(15);
    }
    expect(informe.frecuencias).toEqual(frecuenciasDe(setups));
    expect(cortes.b).toBeLessThan(1500);
    expect(cortes.a).toBeGreaterThan(1500);
  });

  it("«siempre No entraría» y «siempre Entraría» acaban donde el azar: su mediana, a menos de 46 puntos de la suya", () => {
    // Con los pesos por clase se separan como mucho 43 puntos en 9 semillas; con todos los pesos a 1, al menos 50.
    const mediana = (clave: string) => percentilDe(informe.porTipo[clave][1000], 0.5);
    const azar = mediana("azar n1");
    expect(Math.abs(mediana("siempre_no n1") - azar)).toBeLessThan(46);
    expect(Math.abs(mediana("siempre_si n1") - azar)).toBeLessThan(46);
  });

  it("el azar del nivel 2 queda en Intermedio o por debajo al menos el 95 % de las veces", () => {
    expect(hastaIntermedio(informe.porTipo["azar n2"][1000])).toBeGreaterThanOrEqual(0.95);
  });

  it("el reinicio lleva a cada jugador a mitad de camino de 1.500 justo después de la partida indicada", () => {
    const p: Poblacion = { jugadores: veces(20, { tipo: "ventaja", puntos: 20, nivel: 1 }), decisiones: 301, puntosDeControl: [300, 301], reinicioEn: 300 };
    const i = simular(setups, p, 7);
    const mediana = (control: number) => percentilDe(i.porTipo["ventaja 20 n1"][control], 0.5);
    // con margen 200 una partida mueve bastante, pero la mediana queda más cerca de la mitad del camino que de donde estaba
    const mitad = 1500 + (mediana(300) - 1500) / 2;
    expect(mediana(300)).toBeGreaterThan(1600);
    expect(Math.abs(mediana(301) - mitad)).toBeLessThan(Math.abs(mediana(301) - mediana(300)));
  });

  it("con un reinicio a las 300 partidas, el azar del nivel 2 sigue en Intermedio o por debajo al menos el 95 % de las veces 100 partidas después", () => {
    const conReinicio = simular(setups, { ...poblacion, decisiones: 400, puntosDeControl: [100, 300, 400], reinicioEn: 300 }, 20261101);
    expect(hastaIntermedio(conReinicio.porTipo["azar n2"][400])).toBeGreaterThanOrEqual(0.95);
  });

  it("la mediana de «ventaja 20» llega a Avanzado", () => {
    const mediana = percentilDe(informe.porTipo["ventaja 20 n1"][1000], 0.5);
    expect(["avanzado", "experto", "maestro"]).toContain(rangoDe(mediana, cortes).rango);
  });

  it("la misma semilla da el mismo informe, y otra semilla, otro", () => {
    const pocos = setups.slice(0, 2000);
    const corta: Poblacion = {
      jugadores: [
        { tipo: "azar", nivel: 1 }, { tipo: "azar", nivel: 2 }, { tipo: "siempre_no", nivel: 1 },
        { tipo: "siempre_si", nivel: 2 }, { tipo: "ventaja", puntos: 10, nivel: 1 }, { tipo: "ventaja", puntos: 20, nivel: 2 },
      ],
      decisiones: 60,
      puntosDeControl: [30, 60],
    };
    expect(simular(pocos, corta, 7)).toEqual(simular(pocos, corta, 7));
    expect(simular(pocos, corta, 7)).not.toEqual(simular(pocos, corta, 8));
  });

  it("no empieza si no hay setups para jugar sin repetir o un punto de control se sale", () => {
    const cinco = setups.slice(0, 5);
    expect(() => simular(cinco, { jugadores: [{ tipo: "azar", nivel: 1 }], decisiones: 6, puntosDeControl: [6] }, 1)).toThrow();
    expect(() => simular(cinco, { jugadores: [{ tipo: "azar", nivel: 1 }], decisiones: 5, puntosDeControl: [6] }, 1)).toThrow();
    expect(() => simular(cinco, { jugadores: [{ tipo: "azar", nivel: 1 }], decisiones: 5, puntosDeControl: [5] }, 1)).not.toThrow();
  });
});
