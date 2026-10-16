import { describe, expect, it } from "vitest";
import { destinoVolver } from "./navegacion";

describe("adónde lleva la flecha «Volver»", () => {
  it.each(["/", "/entrenar", "/perfil", "/bienvenida", "/sesion/resumen"])("%s es de la barra (o tiene sus botones): sin flecha", (ruta) => {
    expect(destinoVolver(ruta, true)).toBeNull();
  });
  it.each(["/ajustes", "/legal", "/progreso", "/examenes", "/fondeos"])("%s vuelve a la pantalla de la que venías; abierto directamente, a Perfil", (ruta) => {
    expect(destinoVolver(ruta, true)).toBe(-1);
    expect(destinoVolver(ruta, false)).toBe("/perfil");
  });
  const reto = "0b0c5f8e-3d4a-4f6b-9c1d-2e3f4a5b6c7d";
  it.each([
    ["/examenes/abc", "/examenes"], ["/examenes/abc/aaaaaaaaaaa2", "/examenes/abc"],
    // el reto, como el examen: el final vuelve a la lista de retos y el repaso de un setup, a su final
    [`/fondeo/${reto}`, "/fondeos"], [`/fondeo/${reto}/aaaaaaaaaaa2`, `/fondeo/${reto}`],
    ["/fondeo", "/"], ["/fondeo/jugar", "/"],
    ["/sesion", "/"], ["/no-existe", "/"],
  ])("%s → %s", (ruta, destino) => {
    expect(destinoVolver(ruta, true)).toBe(destino);
  });
});
