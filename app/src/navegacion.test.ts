import { describe, expect, it } from "vitest";
import { destinoVolver } from "./navegacion";

describe("adónde lleva la flecha «Volver»", () => {
  it.each(["/", "/entrenar", "/perfil", "/bienvenida", "/sesion/resumen"])("%s es de la barra (o tiene sus botones): sin flecha", (ruta) => {
    expect(destinoVolver(ruta, true)).toBeNull();
  });
  it.each(["/ajustes", "/legal", "/progreso", "/examenes"])("%s vuelve a la pantalla de la que venías; abierto directamente, a Perfil", (ruta) => {
    expect(destinoVolver(ruta, true)).toBe(-1);
    expect(destinoVolver(ruta, false)).toBe("/perfil");
  });
  it.each([
    ["/examenes/abc", "/examenes"], ["/examenes/abc/aaaaaaaaaaa2", "/examenes/abc"],
    ["/sesion", "/"], ["/no-existe", "/"],
  ])("%s → %s", (ruta, destino) => {
    expect(destinoVolver(ruta, true)).toBe(destino);
  });
});
