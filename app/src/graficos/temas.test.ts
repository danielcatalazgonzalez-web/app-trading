import { describe, expect, it } from "vitest";
import { COLORES_GRAFICO, coloresGrafico } from "./temas";

const HEX = /^#[0-9a-f]{6}$/i;

describe("colores de los gráficos", () => {
  it("todos los colores son hexadecimales válidos, en claro y en oscuro", () => {
    for (const modo of [COLORES_GRAFICO.claro, COLORES_GRAFICO.oscuro]) {
      for (const [clave, valor] of Object.entries(modo)) {
        if (clave === "lineas") (valor as string[]).forEach((c) => expect(c).toMatch(HEX));
        else expect(valor).toMatch(HEX);
      }
      expect(modo.lineas.length).toBeGreaterThanOrEqual(4);
    }
  });
  it("8 colores de línea distintos (con cuenta se ponen varias medias a la vez), ninguno el de las velas", () => {
    for (const modo of [COLORES_GRAFICO.claro, COLORES_GRAFICO.oscuro]) {
      expect(new Set(modo.lineas.map((c) => c.toLowerCase())).size).toBe(8);
      expect(modo.lineas).not.toContain(modo.sube);
      expect(modo.lineas).not.toContain(modo.baja);
    }
  });

  it("por defecto, los del estilo editorial: fondo blanco, verde y rojo apagados y acento en tinta", () => {
    expect(coloresGrafico({}, false)).toMatchObject({ fondo: "#ffffff", sube: "#3f7d63", baja: "#a8534a", acento: "#0a0a0a" });
    expect(coloresGrafico({}, true)).toMatchObject({ fondo: "#0c0c0c", cuadricula: "#171717", texto: "#9e9e9e", sube: "#6fb393", baja: "#d27b70", acento: "#fafafa" });
    expect(coloresGrafico({}, true)).toEqual(COLORES_GRAFICO.oscuro);
  });
  it("los colores elegidos a mano mandan", () => {
    const c = coloresGrafico({ sube: "#000000", fondo: "#fafafa" }, true);
    expect(c.sube).toBe("#000000");
    expect(c.fondo).toBe("#fafafa");
    expect(c.baja).toBe(COLORES_GRAFICO.oscuro.baja);
  });
});
