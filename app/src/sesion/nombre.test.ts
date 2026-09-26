import { describe, expect, it } from "vitest";
import { detalleSesion, sesionesAMedias } from "./nombre";
import type { SesionGuardada } from "./tipos";

const sesion = (o: Partial<SesionGuardada> = {}): SesionGuardada => ({
  id: "s", tipo: "entrenamiento", nivel: 1, tamano: 20, filtros: {}, ids: Array.from({ length: 20 }, (_, i) => `x${i}`),
  indice: 2, respuestas: {}, saltados: [], creada: "", ...o,
});
const nombres = { xauusd: "Oro", eurusd: "EUR/USD", btcusd: "Bitcoin" };

describe("nombre de las sesiones a medias", () => {
  it("activos elegidos (hasta 2 y «+N»), todos, nivel y por dónde va", () => {
    expect(detalleSesion(sesion({ filtros: { activos: ["eurusd", "xauusd"] } }), nombres)).toBe("EUR/USD, Oro · Nivel 1 · 3 / 20");
    expect(detalleSesion(sesion({ filtros: { activos: ["eurusd", "xauusd", "btcusd"] }, nivel: 2 }), nombres)).toBe("EUR/USD, Oro +1 · Nivel 2 · 3 / 20");
    expect(detalleSesion(sesion(), nombres)).toBe("Todos los activos · Nivel 1 · 3 / 20");
  });

  it("la lista: la activa si es de entrenamiento y está a medias, más las aparcadas, por número", () => {
    const activa = sesion({ id: "a", numero: 3 });
    const aparcadas = [sesion({ id: "b", numero: 2 }), sesion({ id: "c", numero: 1 })];
    expect(sesionesAMedias(activa, aparcadas).map((s) => s.id)).toEqual(["c", "b", "a"]);
    expect(sesionesAMedias(sesion({ tipo: "examen" }), aparcadas).map((s) => s.id)).toEqual(["c", "b"]);
    expect(sesionesAMedias(sesion({ indice: 20 }), []).length).toBe(0);   // terminada
  });
});
