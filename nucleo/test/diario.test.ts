import { describe, expect, it } from "vitest";
import {
  type CandidatoDiario, type Casilla, EMOJI_CASILLA, casillaDe, elegirDiario, fechaLocal, fechasValidas, numeroReto,
  proximoInstante, racha, rTotalDiario, sumarDias, textoTarjeta, zonaValida,
} from "../src/diario";
import type { DecisionRevelada } from "../src/progreso";

const categorias = { activo: "eurusd", estrategia: "e", tendencia: "t", volatilidad: "v", sesion: "s", dificultad: "media" };
const decision = (d: string, rEstrategia: number): DecisionRevelada =>
  ({ setup: "s", nivel: 1, decision: d, direccion: "compra", rCompra: rEstrategia, rVenta: -1, categorias });

describe("fechas y número", () => {
  it("ayer, hoy y mañana en UTC; los días se suman sobre el calendario; el primer reto es el #1", () => {
    expect(fechasValidas(Date.parse("2026-10-12T23:30:00Z"))).toEqual(["2026-10-11", "2026-10-12", "2026-10-13"]);
    expect(sumarDias("2026-02-28", 1)).toBe("2026-03-01");
    expect(sumarDias("2026-01-01", -1)).toBe("2025-12-31");
    expect(numeroReto("2026-10-12", "2026-10-12")).toBe(1);
    expect(numeroReto("2027-10-12", "2026-10-12")).toBe(366);
  });
});

describe("racha", () => {
  const hoy = "2026-10-12";
  it("sin fechas, 0", () => {
    expect(racha([], hoy)).toEqual({ actual: 0, maxima: 0 });
  });
  it("fechas seguidas que acaban hoy", () => {
    expect(racha(["2026-10-10", "2026-10-11", "2026-10-12"], hoy)).toEqual({ actual: 3, maxima: 3 });
  });
  it("sin la de hoy pero con la de ayer, sigue viva", () => {
    expect(racha(["2026-10-11", "2026-10-10"], hoy)).toEqual({ actual: 2, maxima: 2 });
  });
  it("si la última es anterior a ayer, la actual es 0 (la máxima se queda)", () => {
    expect(racha(["2026-10-09", "2026-10-10"], hoy)).toEqual({ actual: 0, maxima: 2 });
  });
  it("las repetidas y desordenadas cuentan una vez", () => {
    expect(racha(["2026-10-12", "2026-10-11", "2026-10-12", "2026-10-11"], hoy)).toEqual({ actual: 2, maxima: 2 });
  });
  it("un hueco reinicia", () => {
    expect(racha(["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-11", "2026-10-12"], hoy)).toEqual({ actual: 2, maxima: 3 });
  });
});

describe("casillas, R y tarjeta", () => {
  it("acierto si entró y ganó o no entró y perdía; duda si dudó; fallo si no", () => {
    expect(casillaDe(decision("entraria", 1.5))).toBe("acierto");
    expect(casillaDe(decision("no_entraria", -1))).toBe("acierto");
    expect(casillaDe(decision("dudo", 1.5))).toBe("duda");
    expect(casillaDe(decision("entraria", -1))).toBe("fallo");
    expect(casillaDe(decision("no_entraria", 2))).toBe("fallo");
    expect(EMOJI_CASILLA).toEqual({ acierto: "🟩", fallo: "🟥", duda: "⬜" });
  });
  it("la R total suma solo las que entró", () => {
    expect(rTotalDiario([decision("entraria", 2), decision("no_entraria", -1), decision("entraria", 0.4), decision("dudo", 3)])).toBeCloseTo(2.4);
  });
  it("el texto de la tarjeta: sin activos, fechas ni precios; la R con un decimal y coma", () => {
    const casillas: Casilla[] = ["acierto", "fallo", "acierto", "duda", "acierto"];
    expect(textoTarjeta({ numero: 123, casillas, rTotal: 2.4, enlace: "https://x" })).toBe("¿Tú entrarías? · Reto #123 🟩🟥🟩⬜🟩 +2,4 R\nhttps://x");
    expect(textoTarjeta({ numero: 123, casillas, rTotal: -0.75, enlace: "https://x" })).toMatch(/ −0,8 R\nhttps:\/\/x$/);
  });
});

describe("elegir los 5", () => {
  const DIFICULTADES = ["facil", "media", "dificil"] as const;
  // 8 activos con 10 setups cada uno, en orden de momento, con dificultades variadas (distintas en cada activo)
  const colas: Record<string, CandidatoDiario[]> = Object.fromEntries(Array.from({ length: 8 }, (_, a) => {
    const activo = `activo${a}`;
    return [activo, Array.from({ length: 10 }, (_, i) => ({
      setup: `${activo}-${i}`, activo, momento: new Date(Date.UTC(2024, 0, 1 + i * 3 + a)).toISOString(),
      dificultad: DIFICULTADES[(i * (a + 1) + a) % 3],
    }))];
  }));
  const dificultad = (id: string) => Object.values(colas).flat().find((c) => c.setup === id)!.dificultad;

  it("5 setups de 5 activos distintos: 1 fácil, 3 medios y 1 difícil", () => {
    const r = elegirDiario(colas, "2026-10-12")!;
    expect(r.setups).toHaveLength(5);
    expect(new Set(r.setups.map((s) => s.split("-")[0])).size).toBe(5);
    const cuenta = { facil: 0, media: 0, dificil: 0 };
    for (const s of r.setups) cuenta[dificultad(s)]++;
    expect(cuenta).toEqual({ facil: 1, media: 3, dificil: 1 });
  });

  it("la misma fecha da siempre lo mismo; otra fecha, otra cosa", () => {
    expect(elegirDiario(colas, "2026-10-12")).toEqual(elegirDiario(colas, "2026-10-12"));
    expect(elegirDiario(colas, "2026-10-13")!.setups).not.toEqual(elegirDiario(colas, "2026-10-12")!.setups);
  });

  it("en cada activo, los quemados son justo los anteriores al elegido en su cola", () => {
    for (const fecha of ["2026-10-12", "2026-10-13", "2026-11-02"]) {
      const r = elegirDiario(colas, fecha)!;
      for (const elegido of r.setups) {
        const cola = colas[elegido.split("-")[0]];
        const i = cola.findIndex((c) => c.setup === elegido);
        const quemados = r.quemados.filter((q) => q.startsWith(`${elegido.split("-")[0]}-`));
        expect(quemados.sort()).toEqual(cola.slice(0, i).map((c) => c.setup).sort());
        for (const q of quemados) expect(cola.find((c) => c.setup === q)!.momento < cola[i].momento).toBe(true);
      }
      // un activo que no se eligió no quema nada
      const elegidos = new Set(r.setups.map((s) => s.split("-")[0]));
      expect(r.quemados.every((q) => elegidos.has(q.split("-")[0]))).toBe(true);
    }
  });

  it("un gemelo (mismo activo y mismo momento) del elegido también se quema: su «después» enseñaría el del gemelo", () => {
    const momento = "2025-12-01T01:00:00Z";
    const unaCola = (activo: string, dificultad: CandidatoDiario["dificultad"]) => [
      { setup: `${activo}-a`, activo, momento, dificultad },
      { setup: `${activo}-b`, activo, momento, dificultad: "dificil" as const },   // el gemelo, detrás en la cola
      { setup: `${activo}-c`, activo, momento: "2025-12-05T01:00:00Z", dificultad: "media" as const },
    ];
    const colasGemelas = { g0: unaCola("g0", "facil"), g1: unaCola("g1", "media"), g2: unaCola("g2", "media"), g3: unaCola("g3", "media"),
      g4: unaCola("g4", "dificil"), g5: unaCola("g5", "media") };
    const r = elegirDiario(colasGemelas, "2026-10-12")!;
    for (const elegido of r.setups) {
      const [activo, letra] = elegido.split("-");
      if (letra === "a") expect(r.quemados).toContain(`${activo}-b`);
      if (letra === "b") expect(r.quemados).toContain(`${activo}-a`);
    }
  });

  it("si las colas no llegan a la mezcla, nada", () => {
    const soloFaciles = Object.fromEntries(Object.entries(colas).map(([a, c]) => [a, c.map((x) => ({ ...x, dificultad: "facil" as const }))]));
    expect(elegirDiario(soloFaciles, "2026-10-12")).toBeNull();
  });
});

describe("zona, fecha local y próximo aviso", () => {
  it("zonas válidas e inválidas", () => {
    expect(zonaValida("Europe/Madrid")).toBe(true);
    expect(zonaValida("Marte/Base")).toBe(false);
  });
  it("la fecha local de un instante", () => {
    expect(fechaLocal("America/Los_Angeles", Date.parse("2026-10-12T05:00:00Z"))).toBe("2026-10-11");
    expect(fechaLocal("Europe/Madrid", Date.parse("2026-10-12T22:30:00Z"))).toBe("2026-10-13");
  });
  it("el próximo aviso a las 9:00 de Madrid, con los cambios de hora de marzo y octubre", () => {
    expect(proximoInstante("Europe/Madrid", "09:00", Date.parse("2026-03-28T10:00:00Z"))).toBe(Date.parse("2026-03-29T07:00:00Z"));
    expect(proximoInstante("Europe/Madrid", "09:00", Date.parse("2026-10-24T10:00:00Z"))).toBe(Date.parse("2026-10-25T08:00:00Z"));
  });
  it("estrictamente después: justo a la hora del aviso, el del día siguiente", () => {
    expect(proximoInstante("Europe/Madrid", "09:00", Date.parse("2026-06-10T07:00:00Z"))).toBe(Date.parse("2026-06-11T07:00:00Z"));
    expect(proximoInstante("Europe/Madrid", "09:00", Date.parse("2026-06-10T06:59:00Z"))).toBe(Date.parse("2026-06-10T07:00:00Z"));
  });
});
