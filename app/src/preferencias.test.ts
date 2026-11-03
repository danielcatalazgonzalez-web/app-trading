import { describe, expect, it } from "vitest";
import { PREFERENCIAS_INICIALES, guardarPreferencias, leerPreferencias } from "./preferencias";

const almacen = (texto: string | null) => ({ getItem: () => texto });

describe("preferencias", () => {
  it("setups por sesión: se conservan 10, 15, 20, 30 y 50; otro valor vuelve a 20", () => {
    for (const tamano of [10, 15, 20, 30, 50]) expect(leerPreferencias(almacen(JSON.stringify({ tamano }))).tamano).toBe(tamano);
    expect(leerPreferencias(almacen(JSON.stringify({ tamano: 25 }))).tamano).toBe(20);
  });

  it("sin nada guardado, las iniciales", () => {
    expect(leerPreferencias(almacen(null))).toEqual(PREFERENCIAS_INICIALES);
    expect(PREFERENCIAS_INICIALES.graficos).toEqual({ intradia: ["M1", "M15", "H1"], swing: ["H1", "H4", "D1"] });
    expect(PREFERENCIAS_INICIALES.tamano).toBe(20);
    expect(PREFERENCIAS_INICIALES.modo).toBe("oscuro");               // petición del autor: la app, en negro por defecto
    expect(PREFERENCIAS_INICIALES.cuadricula).toBe(false);          // petición del autor: la cuadrícula molesta
    expect(PREFERENCIAS_INICIALES.animacion).toBe("sistema");       // respeta «Quitar animaciones» del móvil
  });

  it("modo de sesión: por defecto Entrenamiento, y uno inválido vuelve a él; el tamaño del examen ya no se guarda", () => {
    expect(PREFERENCIAS_INICIALES.modoSesion).toBe("entrenamiento");
    expect(leerPreferencias(almacen(JSON.stringify({ modoSesion: "otro" })))).toMatchObject({ modoSesion: "entrenamiento" });
    const deAntes = leerPreferencias(almacen(JSON.stringify({ modoSesion: "examen", tamanoExamen: 100 })));   // guardadas antes del examen igual para todos
    expect(deAntes.modoSesion).toBe("examen");
    expect(deAntes).not.toHaveProperty("tamanoExamen");
  });

  it("cuadrícula y animación: valores inválidos vuelven a los iniciales; los válidos se conservan", () => {
    const mal = leerPreferencias(almacen(JSON.stringify({ cuadricula: "sí", animacion: "nunca" })));
    expect(mal.cuadricula).toBe(false);
    expect(mal.animacion).toBe("sistema");
    const bien = leerPreferencias(almacen(JSON.stringify({ cuadricula: true, animacion: "siempre" })));
    expect(bien.cuadricula).toBe(true);
    expect(bien.animacion).toBe("siempre");
  });

  it("el riesgo del reto: 1 % la primera vez; se recuerda uno válido (0,1 % a 10 % en pasos de 0,05 %), si no, 1 %", () => {
    expect(PREFERENCIAS_INICIALES.riesgoReto).toBe(1);
    for (const riesgoReto of [0.1, 0.35, 2.25, 10]) expect(leerPreferencias(almacen(JSON.stringify({ riesgoReto }))).riesgoReto).toBe(riesgoReto);
    for (const riesgoReto of [0.05, 0.33, 12, "1", null]) expect(leerPreferencias(almacen(JSON.stringify({ riesgoReto }))).riesgoReto).toBe(1);
  });

  it("con JSON roto, las iniciales (nunca rompe la app)", () => {
    expect(leerPreferencias(almacen("{roto"))).toEqual(PREFERENCIAS_INICIALES);
    expect(leerPreferencias(almacen("[1,2]"))).toEqual(PREFERENCIAS_INICIALES);
  });

  it("los campos inválidos vuelven a su valor inicial y el resto se conserva", () => {
    const p = leerPreferencias(almacen(JSON.stringify({
      modo: "oscuro", temaGrafico: "inventado", aMano: { sube: "#123456", baja: "rojo" },
      graficos: { intradia: ["M1", "X9", "H1"], swing: ["H4", "D1", "H1"] },
      zonaHoraria: "Marte/Olympus", nivel: 2, tamano: 25,
      filtros: { activos: ["xauusd", "MAL!"], estilos: ["swing", "otro"], indicadores: ["RSI", "Nada"] },
      indicadoresExtra: [{ tipo: "ema", periodo: 30 }, { tipo: "ema", periodo: -1 }, { tipo: "raro" }],
    })));
    expect(p.modo).toBe("oscuro");
    expect(p).not.toHaveProperty("temaGrafico");   // los temas de gráficos ya no existen: se ignora
    expect(p.aMano).toEqual({ sube: "#123456" });
    expect(p.graficos).toEqual({ intradia: ["M1", "M15", "H1"], swing: ["H4", "D1", "H1"] });
    expect(p.zonaHoraria).toBe("dispositivo");
    expect(p.nivel).toBe(2);
    expect(p.tamano).toBe(20);
    expect(p.filtros.activos).toEqual(["xauusd"]);
    expect(p.filtros.estilos).toEqual(["swing"]);
    expect(p.filtros.indicadores).toEqual(["RSI"]);
    expect(p.indicadoresExtra).toEqual([{ tipo: "ema", periodo: 30 }]);
  });

  it("los indicadores nuevos se leen; los rotos, fuera de rango o desconocidos se descartan", () => {
    const keltner = { tipo: "keltner", periodo: 20, multiplicador: 1.5, periodoAtr: 10 };
    const sar = { tipo: "sar", inicio: 0.015, paso: 0.02, maximo: 0.2 };
    const p = leerPreferencias(almacen(JSON.stringify({
      indicadoresExtra: [
        keltner, sar, { tipo: "pivotes" },
        { tipo: "sar", inicio: 2, paso: 0.02, maximo: 0.2 }, { tipo: "sar", inicio: 0.3, paso: 0.02, maximo: 0.2 },
        { tipo: "macd", rapida: 26, lenta: 12, senal: 9 }, { tipo: "ichimoku" }, { tipo: "estocastico", periodo: 14, suavizadoK: 1 },
        { tipo: "keltner", periodo: 20.5, multiplicador: 2, periodoAtr: 10 }, { tipo: "cci", periodo: "20" },
      ],
    })));
    expect(p.indicadoresExtra).toEqual([keltner, sar, { tipo: "pivotes" }]);
  });

  it("lo guardado se lee igual", () => {
    const datos = new Map<string, string>();
    const almacenReal = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
    const p = { ...PREFERENCIAS_INICIALES, modo: "oscuro" as const, zonaHoraria: "Asia/Kolkata", tamano: 50 as const };
    guardarPreferencias(p, almacenReal);
    expect(leerPreferencias(almacenReal)).toEqual(p);
  });

  it("con el almacenamiento del navegador bloqueado, las iniciales, y guardar no rompe la app", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new DOMException("bloqueado", "SecurityError"); } });
    try {
      expect(leerPreferencias()).toEqual(PREFERENCIAS_INICIALES);
      expect(() => guardarPreferencias(PREFERENCIAS_INICIALES)).not.toThrow();
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });
});
