import { describe, expect, it } from "vitest";
import { destinoVolver } from "./navegacion";

describe("adónde lleva la flecha «Volver»", () => {
  it("en Inicio y en el resumen no hay flecha", () => {
    expect(destinoVolver("/", true)).toBeNull();
    expect(destinoVolver("/sesion/resumen", true)).toBeNull();
  });
  it("Ajustes vuelve a la pantalla de la que venías; abierto directamente, a Inicio", () => {
    expect(destinoVolver("/ajustes", true)).toBe(-1);
    expect(destinoVolver("/ajustes", false)).toBe("/");
  });
  it.each(["/entrenar", "/sesion", "/legal", "/no-existe"])("%s vuelve a Inicio", (ruta) => {
    expect(destinoVolver(ruta, true)).toBe("/");
  });
});
