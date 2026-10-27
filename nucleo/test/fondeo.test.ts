import { describe, expect, it } from "vitest";
import {
  CAPITAL_TORNEO, type CandidatoReto, DIAS_MINIMOS_TORNEO, LISTA_TORNEO, RIESGO_MAX_TORNEO, RIESGO_MIN_TORNEO, SETUPS_MINIMOS_TORNEO,
  aplicarDecision, construirListaReto, elegirListaTorneo, elegirVentana, estadoInicial, iniciosVentanas, pctFinal, posicionDia, recortarVelas, recorteDespues,
  repetirReto, riesgoValido,
} from "../src/fondeo";

const paso = (riesgo: number | null, r: number, dia = "2024-03-04") => ({ riesgo, r, dia });
const con = (saldo: number, saldoDia = saldo) => ({ ...estadoInicial(10_000), saldo, saldoDia, dia: "2024-03-04" });

describe("riesgoValido", () => {
  it("cualquier riesgo del 0,1 % al 10 %, en pasos de 0,05 %", () => {
    for (const r of [0.1, 0.15, 0.35, 1, 1.15, 2.25, 7.5, 10]) expect(riesgoValido(r), String(r)).toBe(true);
    for (const r of [0, 0.05, 0.12, 0.33, 10.05, 11, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(riesgoValido(r), String(r)).toBe(false);
  });
  it("aguanta el error de coma flotante de las sumas (0,1 + 0,05)", () => {
    expect(riesgoValido(0.1 + 0.05)).toBe(true);
  });
  it("en el torneo, del 0,25 % al 2 %, en pasos de 0,05 % (spec del hito 8, §8.2)", () => {
    expect([RIESGO_MIN_TORNEO, RIESGO_MAX_TORNEO]).toEqual([0.25, 2]);
    for (const r of [0.25, 0.3, 1, 1.95, 2, 0.2 + 0.05]) expect(riesgoValido(r, "torneo"), String(r)).toBe(true);
    for (const r of [0.2, 0.1, 2.05, 2.5, 10, 0.33, Number.NaN]) expect(riesgoValido(r, "torneo"), String(r)).toBe(false);
    expect(riesgoValido(5, "libre")).toBe(true);
  });
});

describe("las condiciones del torneo", () => {
  it("las mismas para todos: 100.000 $, hasta 500 setups y, para clasificar, 50 setups en 10 días operados", () => {
    expect([CAPITAL_TORNEO, LISTA_TORNEO, SETUPS_MINIMOS_TORNEO, DIAS_MINIMOS_TORNEO]).toEqual([100_000, 500, 50, 10]);
  });
});

describe("aplicarDecision", () => {
  it("el riesgo es un % del saldo del momento: se acumula, en céntimos", () => {
    const uno = aplicarDecision(estadoInicial(10_000), paso(1, 2));
    expect([uno.cambio, uno.estado.saldo, uno.estado.respondidos]).toEqual([20_000, 1_020_000, 1]);
    expect(aplicarDecision(uno.estado, paso(1, 2)).cambio).toBe(20_400);
  });
  it("redondeo simétrico al céntimo", () => {
    expect(aplicarDecision(con(1_000_200), paso(0.25, 1)).cambio).toBe(2_501);    // 2.500,5
    expect(aplicarDecision(con(1_000_200), paso(0.25, -1)).cambio).toBe(-2_501);
  });
  it("no entrar no cambia el saldo, pero cuenta y cambia el día", () => {
    const { estado, cambio, final } = aplicarDecision(con(1_000_000), paso(null, -3, "2024-03-05"));
    expect([cambio, estado.saldo, estado.dia, estado.respondidos, final]).toEqual([0, 1_000_000, "2024-03-05", 1, null]);
  });
  it("cambio de día: antes de aplicar, el saldo al empezar el día pasa a ser el actual", () => {
    let e = aplicarDecision(estadoInicial(10_000), paso(2, -1, "2024-03-04")).estado;   // 980.000
    expect(e.saldoDia).toBe(1_000_000);
    e = aplicarDecision(e, paso(2, -1, "2024-03-05")).estado;
    expect(e.saldoDia).toBe(980_000);
  });
  it("límite total justo en el borde y a un céntimo", () => {
    expect(aplicarDecision(con(940_000), paso(1, -(40_000 / 9_400))).final).toBe("limite_total");   // 900.000
    expect(aplicarDecision(con(940_000), paso(1, -(39_999 / 9_400))).final).toBeNull();             // 900.001
  });
  it("límite diario justo en el borde y a un céntimo", () => {
    expect(aplicarDecision(con(1_000_000), paso(1, -5)).final).toBe("limite_diario");               // 950.000
    expect(aplicarDecision(con(1_000_000), paso(1, -4.9999)).final).toBeNull();                     // 950.001
  });
  it("el total va antes que el diario, y el objetivo al final", () => {
    expect(aplicarDecision(con(1_000_000), paso(1, -10)).final).toBe("limite_total");               // 900.000: los dos
    expect(aplicarDecision(con(1_000_000), paso(1, 10)).final).toBe("superado");                    // 1.100.000
    expect(aplicarDecision(con(1_000_000), paso(1, 9.9999)).final).toBeNull();                      // 1.099.999
  });
  it("sin objetivo (el torneo): +12 % no da «superado», pero los límites siguen", () => {
    expect(aplicarDecision(con(1_000_000), paso(1, 12), false).final).toBeNull();                   // 1.120.000
    expect(aplicarDecision(con(1_000_000), paso(1, -10), false).final).toBe("limite_total");        // 900.000
    expect(aplicarDecision(con(1_000_000), paso(1, -5), false).final).toBe("limite_diario");        // 950.000
  });
});

describe("repetirReto y pctFinal", () => {
  it("repite las decisiones, se para en el primer final y da los cambios y la curva", () => {
    const { estado, cambios, curva, final } = repetirReto(10_000, Array.from({ length: 8 }, () => paso(2, 1)));
    expect(final).toBe("superado");
    expect(curva).toEqual([1_020_000, 1_040_400, 1_061_208, 1_082_432, 1_104_081]);
    expect(cambios).toEqual([20_000, 20_400, 20_808, 21_224, 21_649]);
    expect([estado.saldo, estado.respondidos]).toEqual([1_104_081, 5]);
  });
  it("sin objetivo no se para en el +10 %: sigue hasta el final de la lista", () => {
    const { estado, cambios, final } = repetirReto(10_000, Array.from({ length: 8 }, () => paso(2, 1)), false);
    expect(final).toBeNull();
    expect([cambios.length, estado.respondidos, estado.saldo]).toEqual([8, 8, 1_171_660]);
  });
  it("% final con dos decimales", () => {
    expect(pctFinal(1_104_081, 1_000_000)).toBe(10.41);
    expect(pctFinal(945_678, 1_000_000)).toBe(-5.43);
    expect(pctFinal(1_000_000, 1_000_000)).toBe(0);
  });
});

const c = (id: string, activo: string, momento: string, cierre = 30): CandidatoReto => ({ id, activo, momento, cierre });

describe("construirListaReto", () => {
  it("ordena por momento y quita los vistos", () => {
    const lista = construirListaReto([c("b", "x", "2024-03-04T12:00:00Z"), c("a", "x", "2024-03-04T10:00:00Z"),
      c("v", "y", "2024-03-04T11:00:00Z")], new Set(["v"]), 1);
    expect(lista.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("del mismo activo salta el que empieza antes de que se cierre el último que se quedó", () => {
    const lista = construirListaReto([c("a", "x", "2024-03-04T10:00:00Z", 90), c("b", "x", "2024-03-04T11:00:00Z"),
      c("c", "x", "2024-03-04T11:30:00Z"), c("d", "y", "2024-03-04T10:30:00Z")], new Set(), 1);
    expect(lista.map((s) => s.id)).toEqual(["a", "d", "c"]);
  });
  it("los vistos se quitan antes de mirar los solapes", () => {
    const lista = construirListaReto([c("v", "x", "2024-03-04T10:00:00Z", 120), c("b", "x", "2024-03-04T11:00:00Z")], new Set(["v"]), 1);
    expect(lista.map((s) => s.id)).toEqual(["b"]);
  });
  it("como mucho 5 por día UTC, elegidos al azar y sin cambiar el orden", () => {
    const dia = Array.from({ length: 8 }, (_, i) => c(`s${i}`, `a${i}`, `2024-03-04T${String(10 + i).padStart(2, "0")}:00:00Z`));
    const otro = c("t", "a0", "2024-03-05T10:00:00Z");
    const lista = construirListaReto([...dia, otro], new Set(), 7);
    expect(lista).toHaveLength(6);
    expect(lista.at(-1)!.id).toBe("t");
    expect(lista.map((s) => s.momento)).toEqual([...lista.map((s) => s.momento)].sort());
    expect(construirListaReto([...dia, otro], new Set(), 7)).toEqual(lista);   // misma semilla, misma lista
  });
});

describe("ventanas", () => {
  it("inicios entre la primera fecha y la última menos 30 días", () => {
    expect(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 12, () => 0.5)).toHaveLength(12);
    expect(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 1, () => 0)).toEqual(["2024-01-01T00:00:00Z"]);
    expect(Date.parse(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 1, () => 0.999999)[0]))
      .toBeLessThanOrEqual(Date.parse("2024-05-31T00:00:00Z"));
  });
  it("con 30 días de datos o menos, un solo inicio: la primera fecha", () => {
    expect(iniciosVentanas("2024-03-01T00:00:00Z", "2024-03-20T00:00:00Z", 12, Math.random)).toEqual(["2024-03-01T00:00:00Z"]);
  });
  it("con otra duración (los 60 días del torneo), entre la primera fecha y la última menos esos días", () => {
    expect(iniciosVentanas("2024-03-01T00:00:00Z", "2024-04-20T00:00:00Z", 12, Math.random, 60)).toEqual(["2024-03-01T00:00:00Z"]);
    expect(Date.parse(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 1, () => 0.999999, 60)[0]))
      .toBeLessThanOrEqual(Date.parse("2024-05-01T00:00:00Z"));
  });
  it("elige, de las que llegan a 20, la de menos vistos; si empatan, al azar; si ninguna, null", () => {
    const de = (n: number) => Array.from({ length: n }, (_, i) => c(`s${i}`, "x", "2024-03-04T10:00:00Z"));
    expect(elegirVentana([{ lista: de(25), vistos: 3 }, { lista: de(19), vistos: 0 }, { lista: de(30), vistos: 1 }], () => 0)).toBe(2);
    expect(elegirVentana([{ lista: de(20), vistos: 1 }, { lista: de(22), vistos: 1 }], () => 0.99)).toBe(1);
    expect(elegirVentana([{ lista: de(19), vistos: 0 }], () => 0)).toBeNull();
  });
  it("con otro mínimo (los 40 del torneo)", () => {
    const de = (n: number) => Array.from({ length: n }, (_, i) => c(`s${i}`, "x", "2024-03-04T10:00:00Z"));
    expect(elegirVentana([{ lista: de(39), vistos: 0 }, { lista: de(40), vistos: 5 }], () => 0, 40)).toBe(1);
    expect(elegirVentana([{ lista: de(39), vistos: 0 }], () => 0, 40)).toBeNull();
  });
});

describe("posición del día y recorte del «después»", () => {
  const momentos = ["2024-03-04T10:00:00Z", "2024-03-04T12:00:00Z", "2024-03-04T15:00:00Z", "2024-03-06T09:00:00Z", "2024-03-06T11:00:00Z"];
  it("Día 2 de 2 · 1 de 2 hoy", () => {
    expect(posicionDia(momentos, 3)).toEqual({ dia: 2, dias: 2, hoy: 1, hoyTotal: 2 });
    expect(posicionDia(momentos, 0)).toEqual({ dia: 1, dias: 2, hoy: 1, hoyTotal: 3 });
    expect(posicionDia(momentos, 5)).toEqual({ dia: 2, dias: 2, hoy: 2, hoyTotal: 2 });   // terminado: el último
    expect(posicionDia([], 0)).toEqual({ dia: 0, dias: 0, hoy: 0, hoyTotal: 0 });
  });
  it("solo las velas que se cierran antes del siguiente setup del mismo activo", () => {
    expect(recorteDespues({ momento: momentos[0] }, { momento: "2024-03-04T22:00:00Z" })).toBe(43_200);
    expect(recorteDespues({ momento: momentos[0] }, null)).toBeNull();
    type V = [number, number, number, number, number, number];
    const velas = {
      M5: Array.from({ length: 289 }, (_, i): V => [i * 300, 0, 1, -1, 0, 1]),
      H1: [[39_600, 0, 1, -1, 0, 1], [43_200, 0, 1, -1, 0, 1]] as V[],
    };
    const recortadas = recortarVelas(velas, 43_200);
    expect(recortadas.M5!.at(-1)![0]).toBe(42_900);
    expect(recortadas.H1!.map((v) => v[0])).toEqual([39_600]);
    expect(recortarVelas(velas, null)).toEqual(velas);
  });
});

describe("elegirListaTorneo", () => {
  it("toma los candidatos en el orden que llegan (el azar) y devuelve la lista por momento", () => {
    const lista = elegirListaTorneo([c("b", "x", "2024-03-06T10:00:00Z"), c("a", "y", "2021-01-04T10:00:00Z"), c("z", "x", "2019-05-02T10:00:00Z")], 2);
    expect(lista.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("del mismo activo no deja dos que se solapen, en ningún sentido; de otro activo, sí", () => {
    const lista = elegirListaTorneo([c("tarde", "x", "2024-03-04T11:00:00Z"), c("antes", "x", "2024-03-04T10:00:00Z", 90),
      c("despues", "x", "2024-03-04T11:20:00Z"), c("otro", "y", "2024-03-04T11:10:00Z"), c("luego", "x", "2024-03-04T11:30:00Z")], 10);
    expect(lista.map((s) => s.id)).toEqual(["tarde", "otro", "luego"]);
  });
  it("como mucho 5 por día UTC, y no pasa de n", () => {
    const dia = Array.from({ length: 8 }, (_, i) => c(`s${i}`, `a${i}`, `2024-03-04T${String(10 + i).padStart(2, "0")}:00:00Z`));
    expect(elegirListaTorneo(dia, 10).map((s) => s.id)).toEqual(["s0", "s1", "s2", "s3", "s4"]);
    expect(elegirListaTorneo(dia, 3)).toHaveLength(3);
  });
});
