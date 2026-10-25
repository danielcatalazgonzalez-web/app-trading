import { describe, expect, it } from "vitest";
import { type Glicko, glicko2 } from "../src/glicko";
import type { CategoriasSetup, DecisionRevelada } from "../src/progreso";
import {
  type ConteoAciertos, DESFASE_NIVEL_2, FRECUENCIAS, claseDe, aciertoEquilibrado, cumpleAciertos, jugarPartida, pesoDe,
  resultadoDe, setupInicial, sumarAcierto,
} from "../src/puntuacion";

const categorias: CategoriasSetup =
  { activo: "xauusd", estrategia: "rebote_rsi", tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "media" };
const d1 = (decision: string, r: number, direccion: "compra" | "venta" = "compra"): DecisionRevelada =>
  ({ setup: "s", nivel: 1, decision, direccion, rCompra: direccion === "compra" ? r : -r, rVenta: direccion === "venta" ? r : -r, categorias });
const d2 = (decision: string, rCompra: number, rVenta: number): DecisionRevelada =>
  ({ setup: "s", nivel: 2, decision, direccion: "compra", rCompra, rVenta, categorias });

// Frecuencias fijas de la prueba: así no dependen de los valores que fije la simulación.
const FREC = { 1: { gana: 0.4, pierde: 0.6 }, 2: { compra: 0.4, venta: 0.4, ninguna: 0.2 } };

describe("claseDe", () => {
  it("nivel 1: por la R de la estrategia, sea cual sea su dirección", () => {
    expect(claseDe(d1("entraria", 1.2))).toBe("gana");
    expect(claseDe(d1("entraria", -1))).toBe("pierde");
    expect(claseDe(d1("no_entraria", 1, "venta"))).toBe("gana");
    expect(claseDe(d1("no_entraria", -1, "venta"))).toBe("pierde");
  });

  it("nivel 2: compra, venta o ninguna de las dos", () => {
    expect(claseDe(d2("compra", 1, -1))).toBe("compra");
    expect(claseDe(d2("no_operar", -1, 2))).toBe("venta");
    expect(claseDe(d2("venta", -1, -1))).toBe("ninguna");
  });
});

describe("pesoDe", () => {
  it("1 / (nº de clases × frecuencia)", () => {
    expect(pesoDe(1, "gana", FREC)).toBeCloseTo(1.25, 10);
    expect(pesoDe(1, "pierde", FREC)).toBeCloseTo(1 / 1.2, 10);
    expect(pesoDe(2, "compra", FREC)).toBeCloseTo(1 / 1.2, 10);
    expect(pesoDe(2, "ninguna", FREC)).toBeCloseTo(5 / 3, 10);
  });

  it("usa FRECUENCIAS por defecto y rechaza una clase de otro nivel", () => {
    expect(pesoDe(1, "gana")).toBeCloseTo(1 / (2 * FRECUENCIAS[1].gana), 10);
    expect(() => pesoDe(1, "compra")).toThrow();
    expect(() => pesoDe(2, "gana")).toThrow();
  });
});

describe("resultadoDe", () => {
  it("acierto 1, fallo 0 y «Dudo» 0,5", () => {
    expect(resultadoDe(d1("entraria", 1))).toBe(1);
    expect(resultadoDe(d1("entraria", -1))).toBe(0);
    expect(resultadoDe(d1("no_entraria", -1))).toBe(1);
    expect(resultadoDe(d1("dudo", 1))).toBe(0.5);
    expect(resultadoDe(d2("no_operar", -1, -1))).toBe(1);
    expect(resultadoDe(d2("compra", -1, 1))).toBe(0);
  });
});

describe("setupInicial", () => {
  it("empieza según el nivel y la dificultad, con el margen y la volatilidad de partida", () => {
    expect(setupInicial(2, "media")).toEqual({ puntuacion: 1680, margen: 350, volatilidad: 0.06 });
    expect(setupInicial(1, "facil").puntuacion).toBe(1350);
    expect(setupInicial(1, "media").puntuacion).toBe(1500);
    expect(setupInicial(1, "dificil").puntuacion).toBe(1650);
    expect(setupInicial(2, "facil").puntuacion).toBe(1530);
    expect(setupInicial(2, "dificil").puntuacion).toBe(1830);
  });

  it("en el nivel 2, un usuario de 1500 espera 1/3 contra un setup recién empezado: el desfase es 400·log10(2) ÷ g(φ₀)", () => {
    expect(DESFASE_NIVEL_2).toBe(180);
    const escala = 400 / Math.LN10;
    const fi = 350 / escala;
    const g = 1 / Math.sqrt(1 + (3 * fi * fi) / (Math.PI * Math.PI));
    const esperado = 1 / (1 + Math.exp(-g * (1500 - setupInicial(2, "media").puntuacion) / escala));
    expect(esperado).toBeCloseTo(1 / 3, 3);
  });
});

describe("jugarPartida", () => {
  const nuevo = (puntuacion: number, margen: number): Glicko => ({ puntuacion, margen, volatilidad: 0.06 });

  it("entre iguales, lo que sube uno lo baja el otro", () => {
    const igual = nuevo(1500, 350);
    const { usuario, setup } = jugarPartida(igual, igual, d1("entraria", 1), FREC);
    expect(usuario.puntuacion).toBeGreaterThan(1500);
    expect(setup.puntuacion).toBeLessThan(1500);
    expect(usuario.puntuacion - 1500).toBeCloseTo(1500 - setup.puntuacion, 8);
  });

  it("el setup recibe 1 − resultado, con el mismo peso y la puntuación que tenía el usuario antes", () => {
    const u = nuevo(1700, 80), s = nuevo(1450, 120);
    const decision = d1("no_entraria", 1);       // gana la estrategia y el usuario no entra: resultado 0, clase «gana»
    const peso = pesoDe(1, "gana", FREC);
    const { usuario, setup } = jugarPartida(u, s, decision, FREC);
    expect(usuario).toEqual(glicko2(u, [{ rival: s, resultado: 0, peso }]));
    expect(setup).toEqual(glicko2(s, [{ rival: u, resultado: 1, peso }]));
  });

  it("«Dudo» entre iguales no mueve la puntuación, solo el margen", () => {
    const igual = nuevo(1500, 350);
    const { usuario, setup } = jugarPartida(igual, igual, d1("dudo", 1), FREC);
    expect(usuario.puntuacion).toBeCloseTo(1500, 8);
    expect(setup.puntuacion).toBeCloseTo(1500, 8);
    expect(usuario.margen).toBeLessThan(350);
  });

  it("usa FRECUENCIAS cuando no se le pasan otras", () => {
    const igual = nuevo(1500, 350);
    expect(jugarPartida(igual, igual, d1("entraria", 1))).toEqual(jugarPartida(igual, igual, d1("entraria", 1), FRECUENCIAS));
  });
});

describe("contra el azar", () => {
  /** 2.000 setups fijos de 1500 (40 % ganadores) en un orden fijo: 2 ganadores y 3 perdedores, y vuelta a empezar. */
  function jugar(dice: (clase: "gana" | "pierde", vez: number) => "entraria" | "no_entraria"): Glicko {
    const setup = setupInicial(1, "media");
    let usuario: Glicko = { puntuacion: 1500, margen: 350, volatilidad: 0.06 };
    const veces = { gana: 0, pierde: 0 };
    for (let i = 0; i < 2000; i++) {
      const clase = i % 5 < 2 ? "gana" : "pierde";
      const decision = dice(clase, veces[clase]++);
      usuario = jugarPartida(usuario, setup, d1(decision, clase === "gana" ? 1 : -1), FREC).usuario;
    }
    return usuario;
  }

  it("quien dice siempre «No entraría» se queda en torno a 1500", () => {
    const final = jugar(() => "no_entraria");
    expect(Math.abs(final.puntuacion - 1500)).toBeLessThan(25);
  });

  it("quien dice siempre «Entraría» también", () => {
    const final = jugar(() => "entraria");
    expect(Math.abs(final.puntuacion - 1500)).toBeLessThan(25);
  });

  it("quien acierta el 70 % de cada clase pasa de 1600", () => {
    // 7 aciertos de cada 10 ganadores y 7 de cada 10 perdedores
    const final = jugar((clase, vez) => {
      const acierta = vez % 10 < 7;
      return (clase === "gana") === acierta ? "entraria" : "no_entraria";
    });
    expect(final.puntuacion).toBeGreaterThan(1600);
  });
});

describe("% de aciertos equilibrado", () => {
  const vacio: ConteoAciertos = { ganVistos: 0, ganCogidos: 0, perdVistos: 0, perdEvitados: 0, decisiones: 0 };

  it("suma cada decisión de nivel 1 a su clase", () => {
    let c = vacio;
    c = sumarAcierto(c, d1("entraria", 1));        // ganador cogido
    c = sumarAcierto(c, d1("no_entraria", 1));     // ganador que se escapa
    c = sumarAcierto(c, d1("entraria", -1));       // perdedor en el que entra
    c = sumarAcierto(c, d1("no_entraria", -1));    // perdedor evitado
    c = sumarAcierto(c, d1("no_entraria", -1));
    expect(c).toEqual({ ganVistos: 2, ganCogidos: 1, perdVistos: 3, perdEvitados: 2, decisiones: 5 });
  });

  it("no cambia el conteo de origen", () => {
    sumarAcierto(vacio, d1("entraria", 1));
    expect(vacio).toEqual({ ganVistos: 0, ganCogidos: 0, perdVistos: 0, perdEvitados: 0, decisiones: 0 });
  });

  it("«Dudo» y el nivel 2 no suman nada", () => {
    const c: ConteoAciertos = { ganVistos: 3, ganCogidos: 2, perdVistos: 4, perdEvitados: 1, decisiones: 7 };
    expect(sumarAcierto(c, d1("dudo", 1))).toEqual(c);
    expect(sumarAcierto(c, d1("dudo", -1))).toEqual(c);
    expect(sumarAcierto(c, d2("compra", 1, -1))).toEqual(c);
  });

  it("siempre «No entraría» con 40 ganadores y 60 perdedores da 50", () => {
    expect(aciertoEquilibrado({ ganVistos: 40, ganCogidos: 0, perdVistos: 60, perdEvitados: 60, decisiones: 100 })).toBe(50);
  });

  it("30 de 40 cogidos y 45 de 60 evitados da 75", () => {
    expect(aciertoEquilibrado({ ganVistos: 40, ganCogidos: 30, perdVistos: 60, perdEvitados: 45, decisiones: 100 })).toBe(75);
  });

  it("redondea a 2 decimales", () => {
    expect(aciertoEquilibrado({ ganVistos: 3, ganCogidos: 1, perdVistos: 3, perdEvitados: 2, decisiones: 6 })).toBe(50);
    expect(aciertoEquilibrado({ ganVistos: 3, ganCogidos: 2, perdVistos: 3, perdEvitados: 2, decisiones: 6 })).toBe(66.67);
  });

  it("sin ganadores o sin perdedores vistos, null", () => {
    expect(aciertoEquilibrado({ ganVistos: 5, ganCogidos: 3, perdVistos: 0, perdEvitados: 0, decisiones: 5 })).toBeNull();
    expect(aciertoEquilibrado({ ganVistos: 0, ganCogidos: 0, perdVistos: 5, perdEvitados: 3, decisiones: 5 })).toBeNull();
    expect(aciertoEquilibrado(vacio)).toBeNull();
  });

  it("cumpleAciertos exige 100 decisiones, 20 ganadores y 20 perdedores", () => {
    const base: ConteoAciertos = { ganVistos: 40, ganCogidos: 20, perdVistos: 60, perdEvitados: 30, decisiones: 100 };
    expect(cumpleAciertos(base)).toBe(true);
    expect(cumpleAciertos({ ...base, decisiones: 99 })).toBe(false);
    expect(cumpleAciertos({ ...base, ganVistos: 19 })).toBe(false);
    expect(cumpleAciertos({ ...base, perdVistos: 19 })).toBe(false);
    expect(cumpleAciertos({ ...base, ganVistos: 20, perdVistos: 20 })).toBe(true);
  });
});
