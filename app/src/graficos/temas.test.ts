import { describe, expect, it } from "vitest";
import { COLORES_GRAFICO, SOBRE_COLOR, coloresGrafico, textoSobre } from "./temas";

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

  it("por defecto, los de «Tinta y mercado» (tabla del gráfico de DESIGN.md): papel, verde azulado, rojo anaranjado y tinta", () => {
    expect(coloresGrafico({}, false)).toMatchObject({ fondo: "#ffffff", cuadricula: "#f1efec", texto: "#66635e", sube: "#04736a", baja: "#b34121", acento: "#161310" });
    expect(coloresGrafico({}, true)).toMatchObject({ fondo: "#171614", cuadricula: "#22201d", texto: "#b7b4af", sube: "#7ae3d6", baja: "#fe9376", acento: "#f6f5f2" });
    expect(coloresGrafico({}, true)).toEqual(COLORES_GRAFICO.oscuro);
  });
  it("el índigo sustituye al cian, que se confundía con el nuevo verde azulado", () => {
    expect(COLORES_GRAFICO.claro.lineas[5]).toBe("#263d97");
    expect(COLORES_GRAFICO.oscuro.lineas[5]).toBe("#6b8cee");
  });
  it("colores para daltónicos: velas en azul y naranja; los colores a mano siguen mandando", () => {
    expect(coloresGrafico({}, false, true)).toMatchObject({ sube: "#0060a6", baja: "#ad5004", fondo: "#ffffff" });
    expect(coloresGrafico({}, true, true)).toMatchObject({ sube: "#69c1fc", baja: "#fb9f44", fondo: "#171614" });
    expect(coloresGrafico({ sube: "#000000" }, true, true)).toMatchObject({ sube: "#000000", baja: "#fb9f44" });
  });
  it("los colores elegidos a mano mandan", () => {
    const c = coloresGrafico({ sube: "#000000", fondo: "#fafafa" }, true);
    expect(c.sube).toBe("#000000");
    expect(c.fondo).toBe("#fafafa");
    expect(c.baja).toBe(COLORES_GRAFICO.oscuro.baja);
  });
  it("etiquetas de nivel (DESIGN.md): texto «sobre-color» sobre objetivo y stop; la entrada, hundido con tinta-2", () => {
    for (const modo of ["claro", "oscuro"] as const) {
      const c = COLORES_GRAFICO[modo];
      expect(textoSobre(c.sube)).toBe(SOBRE_COLOR[modo]);
      expect(textoSobre(c.baja)).toBe(SOBRE_COLOR[modo]);
      expect(c.etiquetaEntrada).toBe(c.cuadricula);
    }
    expect(COLORES_GRAFICO.claro.textoEntrada).toBe("#3f3d38");
    expect(COLORES_GRAFICO.oscuro.textoEntrada).toBe("#d9d7d3");
  });
  it("con unas velas elegidas a mano, el texto de la etiqueta sigue leyéndose", () => {
    expect(textoSobre("#ffff00")).toBe(SOBRE_COLOR.oscuro);
    expect(textoSobre("#000080")).toBe(SOBRE_COLOR.claro);
  });
});
