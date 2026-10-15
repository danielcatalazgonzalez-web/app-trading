import { describe, expect, it } from "vitest";
import { T } from "./textos";

describe("textos con número: singular con 1, plural con el resto (también con 0)", () => {
  it("decisiones y operaciones (revisión, progreso y final del reto)", () => {
    expect(T.revision.decisiones(1)).toBe("1 decisión");
    expect(T.revision.decisiones(30)).toBe("30 decisiones");
    expect(T.revision.operaciones(1)).toBe("1 operación");
    expect(T.revision.operaciones(0)).toBe("0 operaciones");
    expect(T.progreso.decisiones(1)).toBe("1 decisión");
    expect(T.progreso.faltan(1)).toBe("Falta 1 decisión");
    expect(T.progreso.faltan(19)).toBe("Faltan 19 decisiones");
  });

  it("lo que habría pasado con los descartados y las dudas", () => {
    expect(T.resumen.descartadas(1, 1)).toBe("De los setups que descartaste, 1 habría ganado y 1 habría perdido.");
    expect(T.resumen.descartadas(3, 0)).toBe("De los setups que descartaste, 3 habrían ganado y 0 habrían perdido.");
    expect(T.revision.dudas(1, 1, 0)).toBe("Dudaste en 1: 1 habría ganado y 0 habrían perdido.");
    expect(T.revision.dudas(20, 4, 16)).toBe("Dudaste en 20: 4 habrían ganado y 16 habrían perdido.");
  });

  it("filtros: «1 elegido» y «1 setup cumple estos filtros»", () => {
    expect(T.filtros.elegidos(1)).toBe("1 elegido");
    expect(T.filtros.elegidos(3)).toBe("3 elegidos");
    expect(T.entrenar.contador(1)).toBe("1 setup cumple estos filtros");
    expect(T.entrenar.contador(118_800)).toBe("Unos 118.800 setups cumplen estos filtros");
  });

  it("el nivel, con mayúscula como en el resto de la app («Oro · Nivel 1 · 3 / 20»)", () => {
    expect(T.historial.fila(30, 1)).toBe("30 setups · Nivel 1");
  });
});
