import { describe, expect, it } from "vitest";
import { TEMAS_GRAFICO, coloresGrafico } from "./temas";

const HEX = /^#[0-9a-f]{6}$/i;

describe("temas de los gráficos", () => {
  it("todos los colores son hexadecimales válidos, en claro y en oscuro", () => {
    for (const tema of Object.values(TEMAS_GRAFICO)) {
      for (const modo of [tema.claro, tema.oscuro]) {
        for (const [clave, valor] of Object.entries(modo)) {
          if (clave === "lineas") (valor as string[]).forEach((c) => expect(c).toMatch(HEX));
          else expect(valor).toMatch(HEX);
        }
        expect(modo.lineas.length).toBeGreaterThanOrEqual(4);
      }
    }
  });
  it("Papel y oro es el del artefacto", () => {
    expect(coloresGrafico("papel", {}, false)).toMatchObject({ fondo: "#ffffff", sube: "#16866a", baja: "#c0453a", acento: "#b07d12" });
  });
  it("los colores a mano mandan sobre el tema", () => {
    const c = coloresGrafico("daltonicos", { sube: "#000000", fondo: "#fafafa" }, true);
    expect(c.sube).toBe("#000000");
    expect(c.fondo).toBe("#fafafa");
    expect(c.baja).toBe(TEMAS_GRAFICO.daltonicos.oscuro.baja);
  });
});
