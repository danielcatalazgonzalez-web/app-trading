import { riesgoValido } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { PASOS_RIESGO, avisoLimite, bajarRiesgo, indiceRiesgo, subirRiesgo } from "./riesgo";

describe("los pasos del riesgo", () => {
  it("del 0,1 % al 10 %: de 0,05 en 0,05 hasta el 1 %, de 0,25 hasta el 5 % y de 0,5 hasta el 10 %", () => {
    expect(PASOS_RIESGO[0]).toBe(0.1);
    expect(PASOS_RIESGO.at(-1)).toBe(10);
    expect(PASOS_RIESGO.slice(0, 4)).toEqual([0.1, 0.15, 0.2, 0.25]);
    expect(PASOS_RIESGO.slice(17, 21)).toEqual([0.95, 1, 1.25, 1.5]);
    expect(PASOS_RIESGO.slice(33, 37)).toEqual([4.75, 5, 5.5, 6]);
    expect(PASOS_RIESGO).toHaveLength(45);
    for (const r of PASOS_RIESGO) expect(riesgoValido(r), String(r)).toBe(true);
    expect(PASOS_RIESGO.every((r, i) => i === 0 || r > PASOS_RIESGO[i - 1])).toBe(true);
  });

  it("«+» y «−» saltan al paso de al lado, sin pasarse de los extremos", () => {
    expect(subirRiesgo(1)).toBe(1.25);
    expect(subirRiesgo(0.95)).toBe(1);
    expect(bajarRiesgo(1.25)).toBe(1);
    expect(bajarRiesgo(5.5)).toBe(5);
    expect(bajarRiesgo(0.1)).toBe(0.1);
    expect(subirRiesgo(10)).toBe(10);
    expect(subirRiesgo(1.1)).toBe(1.25);   // uno fuera de los pasos (guardado de antes): al siguiente
    expect(bajarRiesgo(1.1)).toBe(1);
  });

  it("la posición del deslizador: el paso más cercano", () => {
    expect(indiceRiesgo(0.1)).toBe(0);
    expect(indiceRiesgo(1)).toBe(18);
    expect(indiceRiesgo(10)).toBe(44);
    expect(indiceRiesgo(1.1)).toBe(18);
  });
});

describe("el aviso de límite si toca el stop (−1 R), con las reglas del reto", () => {
  const reto = { saldo: 1_000_000, saldoInicioDia: 1_000_000, capital: 1_000_000 };
  it("el diario (−5 % del saldo al empezar el día), también justo en el límite", () => {
    expect(avisoLimite(reto, 4.95)).toBeNull();
    expect(avisoLimite(reto, 5)).toBe("diario");
    expect(avisoLimite(reto, 6)).toBe("diario");
  });
  it("el total (−10 % del capital) manda sobre el diario", () => {
    expect(avisoLimite({ ...reto, saldo: 950_000, saldoInicioDia: 950_000 }, 6)).toBe("total");
  });
  it("el diario cuenta desde el saldo al empezar el día, no desde el de ahora", () => {
    expect(avisoLimite({ ...reto, saldo: 970_000 }, 2.5)).toBe("diario");   // 970.000 − 24.250 ≤ 950.000
  });
});
