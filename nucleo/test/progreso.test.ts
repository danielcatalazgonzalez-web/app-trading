import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/aleatorio";
import {
  type CategoriasSetup, DIMENSIONES, type DecisionRevelada, aciertoDe, construirRevision, mapaDelOjo, percentil,
  puntosFuertesYDebiles, rMostrada, ventajaDe,
} from "../src/progreso";

let contador = 0;
const cat = (o: Partial<CategoriasSetup> = {}): CategoriasSetup =>
  ({ activo: "xauusd", estrategia: "rebote_rsi", tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", ...o });
const d1 = (decision: string, r: number, o: Partial<CategoriasSetup> = {}): DecisionRevelada =>
  ({ setup: `s${contador++}`, nivel: 1, decision, direccion: "compra", rCompra: r, rVenta: -r, categorias: cat(o) });

describe("progreso: decisiones sueltas", () => {
  it("acierto y r mostrada en los niveles 1 y 2", () => {
    expect(aciertoDe(d1("entraria", 1.2))).toBe(true);
    expect(aciertoDe(d1("entraria", -1))).toBe(false);
    expect(aciertoDe(d1("no_entraria", -1))).toBe(true);
    expect(aciertoDe(d1("dudo", 1.2))).toBeNull();
    const d2 = { ...d1("no_operar", 0), nivel: 2 as const, rCompra: -1, rVenta: -1 };
    expect(aciertoDe(d2)).toBe(true);
    expect(rMostrada(d2)).toBeNull();
    expect(rMostrada({ ...d2, decision: "venta", rVenta: 1.5 })).toBe(1.5);
    expect(aciertoDe({ ...d2, decision: "venta", rVenta: 1.5 })).toBe(true);
    // nivel 1 con la estrategia vendiendo: la r es la de la venta
    expect(rMostrada({ ...d1("entraria", 1), direccion: "venta", rVenta: -1 })).toBe(-1);
  });

  it("ventaja: sin operaciones o entrando en todo, null", () => {
    expect(ventajaDe([d1("no_entraria", 1)], 1)).toBeNull();
    expect(ventajaDe([d1("entraria", 1), d1("entraria", -1)], 1)).toBeNull();
    expect(ventajaDe([d1("entraria", 2), d1("no_entraria", -1)], 1)).toBeCloseTo(2 - 0.5);
  });
});

describe("progreso: categorías", () => {
  it("puntos fuertes y débiles: mínimo 8 decisiones por categoría", () => {
    const ds = [
      ...Array.from({ length: 8 }, (_, i) => d1(i < 4 ? "entraria" : "no_entraria", i < 4 ? 1.5 : -1, { activo: "xauusd" })),
      ...Array.from({ length: 8 }, (_, i) => d1(i < 4 ? "entraria" : "no_entraria", i < 4 ? -1 : 1.5, { activo: "eurusd" })),
      ...Array.from({ length: 7 }, () => d1("entraria", 3, { activo: "btcusd" })),
    ];
    const { fuerte, debil } = puntosFuertesYDebiles(ds, 1);
    expect(fuerte).toMatchObject({ dimension: "activo", valor: "xauusd", decisiones: 8 });
    expect(debil).toMatchObject({ dimension: "activo", valor: "eurusd" });
  });

  it("mapa: faltan decisiones por debajo de 20; celdas en el orden de DIMENSIONES", () => {
    const ds = Array.from({ length: 25 }, (_, i) => d1(i % 2 ? "entraria" : "no_entraria", i % 3 ? 1.2 : -1, { activo: i < 5 ? "eurusd" : "xauusd" }));
    const { celdas, global } = mapaDelOjo(ds, 1);
    expect(celdas.find((c) => c.valor === "eurusd")).toMatchObject({ decisiones: 5, faltan: 15, veredicto: null });
    expect(celdas.find((c) => c.valor === "xauusd")!.veredicto).not.toBeNull();
    expect(celdas[0].dimension).toBe("activo");
    expect(celdas.map((c) => DIMENSIONES.indexOf(c.dimension))).toEqual([...celdas.map((c) => DIMENSIONES.indexOf(c.dimension))].sort((a, b) => a - b));
    expect(global.n).toBe(25);
  });

  it("mapa: solo cuenta las decisiones de ese nivel", () => {
    const ds = [d1("entraria", 1), { ...d1("compra", 1), nivel: 2 as const }];
    expect(mapaDelOjo(ds, 2).global.n).toBe(1);
  });

  it("mapa: un jugador al azar apenas saca verdes (p < 0,01)", () => {
    // 200 jugadores al azar sobre 60 setups con r fijas: como mucho el 2 % de las celdas en verde
    let verdes = 0;
    let total = 0;
    const azar = mulberry32(7);
    for (let j = 0; j < 200; j++) {
      const ds = Array.from({ length: 60 }, (_, i) => d1(azar() % 2 ? "entraria" : "no_entraria", i % 5 < 2 ? 1.2 : -1,
        { activo: i % 2 ? "xauusd" : "eurusd" }));
      for (const c of mapaDelOjo(ds, 1).celdas) {
        if (!c.veredicto) continue;
        total++;
        if (c.veredicto.estado === "verde") verdes++;
      }
    }
    expect(total).toBeGreaterThan(1000);
    expect(verdes / total).toBeLessThanOrEqual(0.02);
  }, 30_000);   // simulación determinista (semilla fija), pero pesada: con el equipo cargado pasa de los 5 s por defecto
});

describe("progreso: revisión y percentil", () => {
  it("revisión: completa, r media, dudas y repaso", () => {
    const ds = [d1("entraria", 1.2), d1("dudo", -1), d1("dudo", 1.2), d1("no_entraria", -1)];
    const r = construirRevision(ds, 1, 30);
    expect(r).toMatchObject({ nivel: 1, tamano: 30, respondidas: 4, completa: false, rMedia: 1.2, dudas: { total: 2, ganaron: 1, perdieron: 1 } });
    expect(r.veredicto.estado).toBe("datos_insuficientes");
    expect(r.setups[0]).toMatchObject({ decision: "entraria", r: 1.2, acierto: true });
    expect(construirRevision([{ ...d1("compra", 1), nivel: 2 }], 2, 30).dudas).toBeNull();
  });

  it("percentil: empates cuentan la mitad; menos de 50, null", () => {
    expect(percentil(30, 10, 60)).toBe(58);
    expect(percentil(10, 0, 49)).toBeNull();
  });
});
