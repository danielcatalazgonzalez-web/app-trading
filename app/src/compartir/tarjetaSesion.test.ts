import { describe, expect, it } from "vitest";
import type { Decision, ResultadoSetup } from "../api/tipos";
import type { RespuestaGuardada, SesionGuardada } from "../sesion/tipos";
import { datosTarjeta } from "./tarjetaSesion";

const HOY = new Date("2026-10-31T12:00:00Z");

/** El resultado de un setup cuya estrategia compraba: la compra da `rCompra` y la venta `rVenta`. */
const resultado = (rCompra: number, rVenta: number) => ({
  v: 1, id: "x", direccion: "compra", velas: {},
  compra: { r: rCompra, toca: rCompra > 0 ? "objetivo" : "stop", minutos: 30 }, venta: { r: rVenta, toca: rVenta > 0 ? "objetivo" : "stop", minutos: 30 },
}) as unknown as ResultadoSetup;
const GANA = resultado(1.2, -1);    // la estrategia (compra) gana
const PIERDE = resultado(-1, 1.2);  // la estrategia pierde y la venta gana
const NINGUNO = resultado(-1, -1);  // pierden los dos lados

type Respuesta = { decision: Decision; resultado?: ResultadoSetup; estado?: RespuestaGuardada["estado"] };

function sesion(nivel: 1 | 2, respuestas: Respuesta[], filtros: SesionGuardada["filtros"] = {}): SesionGuardada {
  const ids = respuestas.map((_, i) => `setup${i}`);
  return {
    id: "s1", tipo: "entrenamiento", nivel, tamano: ids.length, filtros, ids, indice: ids.length, saltados: [], creada: HOY.toISOString(),
    respuestas: Object.fromEntries(respuestas.map((r, i) => [ids[i], { decision: r.decision, estado: r.estado ?? "enviada", resultado: r.resultado }])),
  };
}

describe("datos de la tarjeta de una sesión (spec del 2026-10-29, §4.6)", () => {
  it("nivel 1, 13 aciertos de 20: 65 % frente al 50 % del azar, ganadores cogidos y perdedores evitados, y la mejor racha", () => {
    // G+ ganador cogido, G− ganador descartado, P+ perdedor evitado, P− perdedor en el que entró
    const claves = ["G+", "G+", "P+", "P-", "G+", "P+", "P+", "P+", "P+", "G-", "G+", "P-", "P-", "G+", "P+", "P-", "G-", "G+", "P+", "P-"];
    const respuestas = claves.map((k): Respuesta => ({
      decision: (k === "G+" || k === "P-") ? "entraria" : "no_entraria", resultado: k[0] === "G" ? GANA : PIERDE,
    }));
    const d = datosTarjeta(sesion(1, respuestas, { activos: ["eurusd"], estilos: ["intradia"], dificultades: ["media"] }), HOY, { eurusd: "EUR/USD" });
    expect(d).toMatchObject({
      fecha: "31 oct 2026", eleccion: "EUR/USD · Intradía · Dificultad media · Nivel 1",
      aciertos: 13, decisiones: 20, pct: 65, pctAzar: 50, entradas: 11,
      desglose: [{ etiqueta: "Ganadores cogidos", valor: "6/8" }, { etiqueta: "Perdedores evitados", valor: "7/12" }],
      mejorRacha: 5,   // del 5.º al 9.º
    });
    expect(d.rTotal).toBeCloseTo(6 * 1.2 - 5, 6);
    expect(d.casillas).toEqual(claves.map((k) => (k.endsWith("+") ? "acierto" : "fallo")));
  });

  it("nivel 2: 33 % del azar, y las compras, ventas y «no operar» acertadas", () => {
    const d = datosTarjeta(sesion(2, [
      { decision: "compra", resultado: GANA }, { decision: "compra", resultado: GANA }, { decision: "compra", resultado: PIERDE },
      { decision: "venta", resultado: PIERDE }, { decision: "venta", resultado: GANA },
      { decision: "no_operar", resultado: NINGUNO }, { decision: "no_operar", resultado: GANA },
    ]), HOY);
    expect(d).toMatchObject({
      eleccion: "Todos los activos · Nivel 2", aciertos: 4, decisiones: 7, pct: 57, pctAzar: 33, entradas: 5,
      desglose: [{ etiqueta: "Compras acertadas", valor: "2/3" }, { etiqueta: "Ventas acertadas", valor: "1/2" },
                 { etiqueta: "«No operar» acertados", valor: "1/2" }],
      casillas: ["acierto", "acierto", "fallo", "acierto", "fallo", "acierto", "fallo"], mejorRacha: 2,
    });
    expect(d.rTotal).toBeCloseTo(1.2 + 1.2 - 1 + 1.2 - 1, 6);
  });

  it("«Dudo» es una casilla gris fuera del %, corta la racha, y las fallidas y las pendientes no cuentan (Review Focus 4)", () => {
    const d = datosTarjeta(sesion(1, [
      { decision: "entraria", resultado: GANA },
      { decision: "dudo", resultado: GANA },
      { decision: "entraria", resultado: GANA },
      { decision: "entraria", estado: "fallida" },
      { decision: "no_entraria", estado: "pendiente" },
      { decision: "entraria", resultado: PIERDE },
    ]), HOY);
    expect(d).toMatchObject({ casillas: ["acierto", "dudo", "acierto", "fallo"], aciertos: 2, decisiones: 3, pct: 67, mejorRacha: 1, entradas: 3,
                              desglose: [{ etiqueta: "Ganadores cogidos", valor: "2/2" }, { etiqueta: "Perdedores evitados", valor: "0/1" }] });
  });

  it("más de dos activos: los dos primeros y cuántos más; sin nombre en el catálogo, el id en mayúsculas", () => {
    const d = datosTarjeta(sesion(1, [{ decision: "entraria", resultado: GANA }], { activos: ["xauusd", "eurusd", "btcusd"], dificultades: ["facil", "media"] }),
                           HOY, { xauusd: "Oro" });
    expect(d.eleccion).toBe("Oro, EURUSD y 1 más · Dificultad fácil y media · Nivel 1");
  });
});
