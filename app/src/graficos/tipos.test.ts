import { describe, expect, it } from "vitest";
import { nombreIndicador } from "./datos";
import { DEFINICIONES, TIPOS_INDICADOR, crearIndicador, valoresIndicador } from "./tipos";

describe("tipos de indicador", () => {
  it("los 18, en el orden y los grupos de la tabla", () => {
    expect(TIPOS_INDICADOR.map((t) => [t.tipo, t.grupo])).toEqual([
      ["sma", "medias"], ["ema", "medias"], ["wma", "medias"],
      ["bollinger", "bandas"], ["keltner", "bandas"], ["donchian", "bandas"],
      ["sar", "tendencia"], ["supertrend", "tendencia"], ["dmi", "tendencia"],
      ["rsi", "osciladores"], ["estocastico", "osciladores"], ["stoch_rsi", "osciladores"], ["macd", "osciladores"], ["cci", "osciladores"],
      ["atr", "volatilidad"], ["volumen", "volumen"], ["pivotes", "niveles"], ["dia_anterior", "niveles"],
    ]);
    expect(TIPOS_INDICADOR.map((t) => t.nombre)).toEqual([
      "SMA", "EMA", "WMA", "Bollinger", "Keltner", "Donchian", "Parabolic SAR", "Supertrend", "ADX/DMI", "RSI", "Estocástico", "Stoch RSI",
      "MACD", "CCI", "ATR", "Volumen", "Puntos pivote", "Día anterior (máximo y mínimo)",
    ]);
  });

  it("valores por defecto (los del invitado) y habituales de la tabla", () => {
    const habituales = (t: keyof typeof DEFINICIONES) => DEFINICIONES[t].rapidos.map(valoresIndicador);
    expect(DEFINICIONES.ema.porDefecto).toEqual({ tipo: "ema", periodo: 20 });
    expect(habituales("ema")).toEqual(["9", "20", "50", "100", "200"]);
    expect(habituales("wma")).toEqual(["9", "20", "50", "100", "200"]);
    expect(DEFINICIONES.keltner.porDefecto).toEqual({ tipo: "keltner", periodo: 20, multiplicador: 2, periodoAtr: 10 });
    expect(habituales("donchian")).toEqual(["20", "55"]);
    expect(DEFINICIONES.sar.porDefecto).toEqual({ tipo: "sar", inicio: 0.02, paso: 0.02, maximo: 0.2 });
    expect(habituales("sar")).toEqual(["0,02-0,02-0,2"]);
    expect(habituales("supertrend")).toEqual(["10-3", "7-3"]);
    expect(DEFINICIONES.dmi.porDefecto).toEqual({ tipo: "dmi", periodo: 14, suavizado: 14 });
    expect(DEFINICIONES.estocastico.porDefecto).toEqual({ tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 });
    expect(habituales("estocastico")).toEqual(["14-1-3", "14-3-3"]);
    expect(DEFINICIONES.stoch_rsi.porDefecto).toEqual({ tipo: "stoch_rsi", k: 3, d: 3, periodoRsi: 14, periodo: 14 });
    expect(habituales("cci")).toEqual(["14", "20"]);
    expect(DEFINICIONES.volumen.campos).toEqual([]);
    expect(DEFINICIONES.pivotes.porDefecto).toEqual({ tipo: "pivotes" });
    expect(DEFINICIONES.dia_anterior.campos).toEqual([]);
  });

  it("crearIndicador: SAR con 3 decimales y el inicio no mayor que el máximo", () => {
    expect(crearIndicador("sar", { inicio: "0,02", paso: "0,02", maximo: "0,2" })).toEqual({ tipo: "sar", inicio: 0.02, paso: 0.02, maximo: 0.2 });
    expect(crearIndicador("sar", { inicio: "0,015", paso: "0,02", maximo: "0,2" })).toEqual({ tipo: "sar", inicio: 0.015, paso: 0.02, maximo: 0.2 });
    expect(crearIndicador("sar", { inicio: "0,3", paso: "0,02", maximo: "0,2" })).toEqual({ error: "El inicio no puede ser mayor que el máximo" });
    expect(crearIndicador("sar", { inicio: "0,0005", paso: "0,02", maximo: "0,2" })).toEqual({ error: "Inicio: un número de 0,001 a 0,5" });
    expect(crearIndicador("keltner", { periodo: "20", multiplicador: "1,5", periodoAtr: "10" })).toEqual({ tipo: "keltner", periodo: 20, multiplicador: 1.5, periodoAtr: 10 });
    expect(crearIndicador("estocastico", { periodo: "14", suavizadoK: "0", periodoD: "3" })).toEqual({ error: "Suavizado de %K: un número entero de 1 a 100" });
  });

  it("crea el indicador con cualquier valor válido; admite la coma decimal", () => {
    expect(crearIndicador("ema", { periodo: "13" })).toEqual({ tipo: "ema", periodo: 13 });
    expect(crearIndicador("sma", { periodo: " 500 " })).toEqual({ tipo: "sma", periodo: 500 });
    expect(crearIndicador("bollinger", { periodo: "20", desviaciones: "2,5" })).toEqual({ tipo: "bollinger", periodo: 20, desviaciones: 2.5 });
    expect(crearIndicador("macd", { rapida: "8", lenta: "21", senal: "5" })).toEqual({ tipo: "macd", rapida: 8, lenta: 21, senal: 5 });
  });

  it("lo que no vale lo dice: fuera de rango, con decimales donde van enteros, vacío, o la rápida no menor que la lenta", () => {
    expect(crearIndicador("ema", { periodo: "1" })).toEqual({ error: "Período: un número entero de 2 a 500" });
    expect(crearIndicador("rsi", { periodo: "14,5" })).toEqual({ error: "Período: un número entero de 2 a 500" });
    expect(crearIndicador("sma", { periodo: "" })).toEqual({ error: "Período: un número entero de 2 a 500" });
    expect(crearIndicador("atr", { periodo: "501" })).toEqual({ error: "Período: un número entero de 2 a 500" });
    expect(crearIndicador("bollinger", { periodo: "20", desviaciones: "9" })).toEqual({ error: "Desviaciones: un número de 0,5 a 5" });
    expect(crearIndicador("macd", { rapida: "30", lenta: "26", senal: "9" })).toEqual({ error: "La rápida tiene que ser menor que la lenta" });
  });

  it("el chip enseña solo los valores; el nombre lleva la coma decimal", () => {
    expect(valoresIndicador({ tipo: "ema", periodo: 9 })).toBe("9");
    expect(valoresIndicador({ tipo: "macd", rapida: 12, lenta: 26, senal: 9 })).toBe("12-26-9");   // el guion, como en el nombre; el punto medio separa indicadores («EMA 21 · 50 · 200»)
    expect(valoresIndicador({ tipo: "bollinger", periodo: 20, desviaciones: 2.5 })).toBe("20-2,5");
    expect(nombreIndicador({ tipo: "bollinger", periodo: 20, desviaciones: 2.5 })).toBe("Bollinger 20-2,5");
  });
});
