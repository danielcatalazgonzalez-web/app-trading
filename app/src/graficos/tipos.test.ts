import { describe, expect, it } from "vitest";
import { nombreIndicador } from "./datos";
import { TIPOS_INDICADOR, crearIndicador, valoresIndicador } from "./tipos";

describe("tipos de indicador", () => {
  it("los 7, cada uno con su período por defecto (el del invitado) y sus períodos habituales", () => {
    expect(TIPOS_INDICADOR.map((t) => t.nombre)).toEqual(["SMA", "EMA", "Bollinger", "RSI", "MACD", "ATR", "Volumen"]);
    const ema = TIPOS_INDICADOR.find((t) => t.tipo === "ema")!;
    expect(ema.porDefecto).toEqual({ tipo: "ema", periodo: 20 });
    expect(ema.rapidos.map(valoresIndicador)).toEqual(["9", "20", "50", "100", "200"]);
    expect(TIPOS_INDICADOR.find((t) => t.tipo === "volumen")!.campos).toEqual([]);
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
