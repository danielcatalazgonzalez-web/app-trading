import { describe, expect, it } from "vitest";
import { crearAlmacenDispositivo } from "./almacen";
import type { SesionGuardada } from "./tipos";

describe("almacén del dispositivo (IndexedDB)", () => {
  it("guarda y borra sesión, «antes» y cola por separado", async () => {
    const a = crearAlmacenDispositivo("prueba-almacen");
    const sesion = { id: "s1", ids: ["x", "y"] } as unknown as SesionGuardada;
    await a.guardarSesion(sesion);
    await a.guardarAntes("x", { id: "x" } as never);
    await a.guardarCola([{ sesion: "s1", setup: "x", decision: "dudo" }]);
    expect(await a.leerSesion()).toEqual(sesion);
    expect(await a.leerAntes("x")).toEqual({ id: "x" });
    await a.borrarSesion();
    await a.borrarAntes(["x", "y"]);
    expect(await a.leerSesion()).toBeUndefined();
    expect(await a.leerAntes("x")).toBeUndefined();
    expect(await a.leerCola()).toEqual([{ sesion: "s1", setup: "x", decision: "dudo" }]);   // la cola sobrevive
  });

  it("sin cola guardada, lista vacía", async () => {
    expect(await crearAlmacenDispositivo("prueba-vacia").leerCola()).toEqual([]);
  });
});
