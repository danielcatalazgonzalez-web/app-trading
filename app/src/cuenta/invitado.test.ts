import { describe, expect, it } from "vitest";
import { PREFERENCIAS_INICIALES } from "../preferencias";
import { limitarFiltrosInvitado, quedanInvitado, unaOpcion } from "./invitado";

describe("límites del invitado en la app", () => {
  it("una opción por filtro básico, nunca «Difícil» y ningún filtro avanzado", () => {
    const f = limitarFiltrosInvitado({
      ...PREFERENCIAS_INICIALES.filtros, activos: ["xauusd", "eurusd"], estilos: ["intradia", "swing"],
      dificultades: ["dificil", "media", "facil"], indicadores: ["RSI"], tendencias: ["alcista"], volatilidades: ["alta"], sesiones: ["asia"],
    });
    expect(f).toEqual({ activos: ["xauusd"], estilos: ["intradia"], dificultades: ["media"], indicadores: [], tendencias: [], volatilidades: [], sesiones: [] });
  });

  it("elegir otra opción sustituye a la anterior; quitar funciona igual", () => {
    expect(unaOpcion(["xauusd", "eurusd"], ["xauusd"])).toEqual(["eurusd"]);
    expect(unaOpcion([], ["xauusd"])).toEqual([]);
    expect(unaOpcion(["xauusd"], [])).toEqual(["xauusd"]);
  });

  it("lo que le queda, nunca negativo", () => {
    expect(quedanInvitado(6)).toBe(14);
    expect(quedanInvitado(25)).toBe(0);
  });
});
