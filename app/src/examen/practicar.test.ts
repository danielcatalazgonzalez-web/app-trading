import type { CategoriaVentaja } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { etiquetaCategoria, filtrosParaPracticar } from "./practicar";

describe("«Practicar esto»", () => {
  it.each([
    [{ dimension: "activo", valor: "xauusd" }, { activos: ["xauusd"] }],
    [{ dimension: "estrategia", valor: "rebote_rsi" }, { indicadores: ["RSI"] }],
    [{ dimension: "estrategia", valor: "ruptura_rango" }, { indicadores: ["solo_precio"] }],
    [{ dimension: "dificultad", valor: "media" }, { dificultades: ["media"] }],
    [{ dimension: "tendencia", valor: "rango" }, { tendencias: ["rango"] }],
    [{ dimension: "volatilidad", valor: "alta" }, { volatilidades: ["alta"] }],
    [{ dimension: "sesion", valor: "londres" }, { sesiones: ["londres"] }],
  ])("filtrosParaPracticar(%j)", (c, esperado) => {
    expect(filtrosParaPracticar(c as CategoriaVentaja)).toEqual(esperado);
  });

  it("etiquetas legibles de cada categoría", () => {
    expect(etiquetaCategoria("activo", "xauusd", { xauusd: "Oro" })).toBe("Activo: Oro");
    expect(etiquetaCategoria("estrategia", "rebote_rsi", {})).toBe("Estrategia: Rebote de RSI");
    expect(etiquetaCategoria("dificultad", "dificil", {})).toBe("Dificultad: Difícil");
    expect(etiquetaCategoria("activo", "desconocido", {})).toBe("Activo: desconocido");
  });
});
