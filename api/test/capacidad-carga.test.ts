import { describe, expect, it } from "vitest";
import { CUOTAS_GRATIS, capacidadDiaria, gastoVacio, mezclar, percentil } from "../scripts/carga/capacidad";

const gasto = (g: Partial<ReturnType<typeof gastoVacio>>) => ({ ...gastoVacio(), ...g });

describe("capacidad del plan gratuito (simulación de carga)", () => {
  it("cuenta cuántos jugadores caben en cada cuota y dice cuál se acaba antes", () => {
    const c = capacidadDiaria(gasto({ peticiones: 100, leidas: 2_500, escritas: 250, r2B: 20 }));
    expect(c.porLimite.peticiones).toBe(1_000);
    expect(c.porLimite.leidas).toBe(2_000);
    expect(c.porLimite.escritas).toBe(400);
    expect(c.porLimite.usuariosFirebase).toBe(3_000);
    expect(c.porLimite.r2A).toBe(Infinity);   // no escribe ficheros
    expect(c).toMatchObject({ maximo: 400, primero: "escritas" });
  });

  it("resta antes lo que gasta la app sola (la tarea programada)", () => {
    const c = capacidadDiaria(gasto({ escritas: 100 }), gasto({ escritas: 20_000 }));
    expect(c.porLimite.escritas).toBe(800);
    expect(capacidadDiaria(gasto({ escritas: 100 }), gasto({ escritas: 200_000 })).porLimite.escritas).toBe(0);
  });

  it("sin gasto en D1 ni en la API, el tope son los usuarios de Firebase", () => {
    expect(capacidadDiaria(gastoVacio())).toMatchObject({ maximo: CUOTAS_GRATIS.usuariosFirebase, primero: "usuariosFirebase" });
  });

  it("mezcla perfiles por su peso", () => {
    const medio = mezclar([{ gasto: gasto({ escritas: 100 }), peso: 3 }, { gasto: gasto({ escritas: 500 }), peso: 1 }]);
    expect(medio.escritas).toBe(200);
    expect(() => mezclar([])).toThrow();
  });

  it("percentil por rango más cercano", () => {
    const v = [5, 1, 4, 2, 3, 6, 7, 8, 9, 10];
    expect(percentil(v, 50)).toBe(5);
    expect(percentil(v, 95)).toBe(10);
    expect(percentil(v, 0)).toBe(1);
    expect(percentil([], 95)).toBe(0);
  });
});
