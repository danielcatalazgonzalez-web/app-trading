import { TickMarkType } from "lightweight-charts";
import { describe, expect, it } from "vitest";
import { desfaseMinutos, marcaEje, momentoSetup, textoHora, tiempoVela } from "./tiempo";

describe("eje de tiempo", () => {
  it("el setup cae en su día de la semana y hora (0 = lunes)", () => {
    expect(textoHora(momentoSetup(2, "15:45"))).toBe("Mié 15:45");
    expect(textoHora(momentoSetup(0, "00:05"))).toBe("Lun 00:05");
    expect(textoHora(momentoSetup(6, "23:59"), false)).toBe("Dom");
  });
  it("las velas se desplazan a la zona del usuario", () => {
    const m = momentoSetup(4, "21:30");
    expect(textoHora(tiempoVela(m, -300, 120))).toBe("Vie 23:25");
    expect(textoHora(tiempoVela(m, 0, 180))).toBe("Sáb 00:30");
  });
  it("nunca escribe una fecha (ni año, ni mes, ni día del mes)", () => {
    const valido = /^((Lun|Mar|Mié|Jue|Vie|Sáb|Dom)( \d{2}:\d{2})?|\d{2}:\d{2})$/;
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
