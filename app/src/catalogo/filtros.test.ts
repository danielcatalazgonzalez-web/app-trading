import { describe, expect, it } from "vitest";
import { PREFERENCIAS_INICIALES } from "../preferencias";
import { aFiltrosSesion, buscarActivos, resumirValores, sesionPuedeSalirCorta } from "./filtros";

const vacio = PREFERENCIAS_INICIALES.filtros;
const activos = [
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" },
  { id: "eurusd", nombre: "EUR/USD", familia: "divisas", unidad: "pips" },
  { id: "btcusd", nombre: "Bitcoin", familia: "cripto", unidad: "$" },
];

describe("filtros de la sesión", () => {
  it("sin nada elegido no se filtra nada", () => {
    expect(aFiltrosSesion(vacio)).toEqual({});
  });
  it("los indicadores se traducen a estrategias; las listas vacías no se envían", () => {
    expect(aFiltrosSesion({ ...vacio, activos: ["xauusd"], indicadores: ["RSI", "solo_precio"], sesiones: [] }))
      .toEqual({ activos: ["xauusd"], estrategias: ["rebote_rsi", "ruptura_rango"] });
  });
  it.each([
    [0, 32400, 20, false],
    [300, 32400, 20, true],
    [5000, 32400, 20, false],
    [500, 32400, 50, true],
  ])("con %i de %i setups y sesiones de %i: ¿puede salir corta? %s", (n, total, tamano, esperado) => {
    expect(sesionPuedeSalirCorta(n, total, tamano)).toBe(esperado);
  });
  it("resume los valores de una fila", () => {
    const etiquetas = { a: "Uno", b: "Dos", c: "Tres", d: "Cuatro" };
    expect(resumirValores([], etiquetas, "Todos")).toBe("Todos");
    expect(resumirValores(["a", "b"], etiquetas, "Todos")).toBe("Uno, Dos");
    expect(resumirValores(["a", "b", "c", "d"], etiquetas, "Todos")).toBe("Uno, Dos y 2 más");
  });
  it("busca activos sin mayúsculas ni tildes, por nombre o por id", () => {
    expect(buscarActivos(activos, "eur").map((a) => a.id)).toEqual(["eurusd"]);
    expect(buscarActivos(activos, "ÓRO").map((a) => a.id)).toEqual(["xauusd"]);
    expect(buscarActivos(activos, "btc").map((a) => a.id)).toEqual(["btcusd"]);
    expect(buscarActivos(activos, "  ")).toHaveLength(3);
  });
});
