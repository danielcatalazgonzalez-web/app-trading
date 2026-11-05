import { TickMarkType } from "lightweight-charts";
import { describe, expect, it } from "vitest";
import { desfaseMinutos, marcaEje, momentoSetup, textoHora, tiempoVela } from "./tiempo";

describe("eje de tiempo", () => {
  it("el setup cae a su hora, sin día de la semana: el catálogo lo lleva fijo (auditoría del 2026-11-04, §3.2.3)", () => {
    expect(textoHora(momentoSetup(2, "15:45"))).toBe("15:45");
    expect(textoHora(momentoSetup(0, "00:05"))).toBe("00:05");
  });
  it("las velas se desplazan a la zona del usuario", () => {
    const m = momentoSetup(4, "21:30");
    expect(textoHora(tiempoVela(m, -300, 120))).toBe("23:25");
    expect(textoHora(tiempoVela(m, 0, 180))).toBe("00:30");
  });
  it("nunca escribe una fecha (ni año, ni mes, ni día del mes) ni un día de la semana", () => {
    const valido = /^\d{2}:\d{2}$/;
    const tipos = [TickMarkType.Year, TickMarkType.Month, TickMarkType.DayOfMonth, TickMarkType.Time, TickMarkType.TimeWithSeconds];
    for (let i = 0; i < 2000; i++) {
      const t = momentoSetup(i % 7, "12:00") - i * 7919;
      for (const tipo of tipos) expect(marcaEje(t, tipo)).toMatch(valido);
      expect(textoHora(t)).toMatch(valido);
    }
  });
  it.each([
    ["UTC", "2026-01-15T12:00:00Z", 0],
    ["Asia/Kolkata", "2026-01-15T12:00:00Z", 330],
    ["America/New_York", "2026-01-15T12:00:00Z", -300],
    ["America/New_York", "2026-07-15T12:00:00Z", -240],
    ["Europe/Madrid", "2026-07-15T12:00:00Z", 120],
  ])("desfase de %s el %s: %i min", (zona, fecha, minutos) => {
    expect(desfaseMinutos(zona, new Date(fecha))).toBe(minutos);
  });
  it("«dispositivo» usa la zona del navegador", () => {
    const ahora = new Date("2026-03-01T10:00:00Z");
    expect(desfaseMinutos("dispositivo", ahora)).toBe(-ahora.getTimezoneOffset());
  });
});
