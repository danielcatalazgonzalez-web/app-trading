import { MIN_DECISIONES_ACIERTOS, PCT_AZAR_NIVEL2 } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { T } from "./textos";

describe("el examen y la ayuda del % (pendientes del hito 9)", () => {
  it("los textos del examen ya no prometen repetidos ni tamaños, y la ayuda del % usa las constantes del núcleo", () => {
    expect(T.examen.sinSetups).toBe("No quedan setups suficientes para un examen: has visto casi todos los difíciles y los medios.");
    expect(T.inicio.examenTexto).toBe("30 setups difíciles de nivel 2 que nunca has visto y, al final, tu veredicto frente al azar.");
    expect(T.rankings.ayudaAciertos).toContain(`un ${Math.round(PCT_AZAR_NIVEL2)}\u00a0%`);
    expect(T.rankings.ayudaAciertos).toContain(`${MIN_DECISIONES_ACIERTOS} decisiones de examen o del torneo`);
  });
});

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

describe("al partir la línea, lo que va junto no se separa (espacio que no se parte)", () => {
  it("«R media: −1,09 R» va entero a la línea siguiente", () => {
    expect(T.revision.rMedia("−1,09\u00a0R")).toBe("R\u00a0media:\u00a0−1,09\u00a0R");
  });

  it("en la revisión del torneo y en las medallas, cada cifra va con lo suyo: «no operó 0 %», «1.º de 30»", () => {
    expect(T.semanal.gente("100\u00a0%", "0\u00a0%", "0\u00a0%")).toBe("Compró\u00a0100\u00a0% · vendió\u00a00\u00a0% · no\u00a0operó\u00a00\u00a0%");
    expect(T.competir.deSemanal("semana del 26 oct", 1, 30)).toBe("Torneo semanal · semana del 26 oct · 1.º\u00a0de\u00a030");
    expect(T.competir.deCompetitivo("sept-oct 2026", 3, 41)).toBe("Competitivo · temporada sept-oct 2026 · 3.º\u00a0de\u00a041");
  });

  it("en el resultado del reto diario, el % va con su cifra: «El 100 % entró» y «Entró el 100 %» (revisión final)", () => {
    expect(T.diario.entro(100)).toBe("El 100\u00a0% entró");
    expect(T.diario.entroEl(100)).toBe("Entró el 100\u00a0%");
  });

  it("los porcentajes fijos del reto y del veredicto", () => {
    // el valor p no es «la probabilidad de que sea suerte» (auditoría del 2026-11-04, §6.2)
    expect(T.veredicto.menosDeUno).toBe("menos de 1 de cada 100 veces");
    expect(T.veredicto.frase("+0,21 R", "8 de cada 100 veces")).not.toMatch(/suerte/);
    expect(T.fondeo.motivos.limite_diario).toBe("Tocaste el límite diario (−5\u00a0%).");
  });
});
