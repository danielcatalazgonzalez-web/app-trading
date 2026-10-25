import { describe, expect, it } from "vitest";
import { periodoAnterior, periodoDe, periodoDeClave, semanaDeFecha } from "../src/periodos";

const ms = (iso: string) => Date.parse(iso);

describe("periodoDe", () => {
  it("la semana va de lunes a lunes, con el lunes como clave", () => {
    const p = periodoDe("semana", ms("2026-10-25T23:59:59Z"));   // domingo
    expect(p.clave).toBe("2026-10-19");
    expect(p.inicio).toBe(ms("2026-10-19T00:00:00Z"));
    expect(p.fin).toBe(ms("2026-10-26T00:00:00Z"));
  });

  it("el lunes a las 00:00 UTC ya es la semana nueva", () => {
    expect(periodoDe("semana", ms("2026-10-26T00:00:00Z")).clave).toBe("2026-10-26");
    expect(periodoDe("semana", ms("2026-10-25T23:59:59.999Z")).clave).toBe("2026-10-19");
  });

  it("la semana cruza el cambio de año", () => {
    const p = periodoDe("semana", ms("2027-01-01T12:00:00Z"));
    expect(p.clave).toBe("2026-12-28");
    expect(p.fin).toBe(ms("2027-01-04T00:00:00Z"));
  });

  it("el mes es el mes natural UTC", () => {
    const p = periodoDe("mes", ms("2026-10-31T23:59:59Z"));
    expect(p).toEqual({ clave: "2026-10", inicio: ms("2026-10-01T00:00:00Z"), fin: ms("2026-11-01T00:00:00Z") });
    expect(periodoDe("mes", ms("2026-12-15T00:00:00Z")).fin).toBe(ms("2027-01-01T00:00:00Z"));
    expect(periodoDe("mes", ms("2024-02-29T10:00:00Z")).fin).toBe(ms("2024-03-01T00:00:00Z"));
  });

  it("la temporada son 2 meses: T1 es enero-febrero y T6 noviembre-diciembre", () => {
    const t5 = periodoDe("temporada", ms("2026-10-31T23:00:00Z"));
    expect(t5.clave).toBe("2026-T5");
    expect(t5.inicio).toBe(ms("2026-09-01T00:00:00Z"));
    expect(t5.fin).toBe(ms("2026-11-01T00:00:00Z"));
    expect(periodoDe("temporada", ms("2026-11-01T00:00:00Z")).clave).toBe("2026-T6");
    expect(periodoDe("temporada", ms("2026-01-01T00:00:00Z")).clave).toBe("2026-T1");
    expect(periodoDe("temporada", ms("2026-02-28T23:59:59Z")).clave).toBe("2026-T1");
    expect(periodoDe("temporada", ms("2026-03-01T00:00:00Z")).clave).toBe("2026-T2");
    expect(periodoDe("temporada", ms("2026-12-31T23:59:59Z")).fin).toBe(ms("2027-01-01T00:00:00Z"));
  });
});

describe("periodoDeClave", () => {
  it("devuelve el mismo periodo que periodoDe", () => {
    expect(periodoDeClave("semana", "2026-10-19")).toEqual(periodoDe("semana", ms("2026-10-22T08:00:00Z")));
    expect(periodoDeClave("mes", "2026-10")).toEqual(periodoDe("mes", ms("2026-10-22T08:00:00Z")));
    expect(periodoDeClave("temporada", "2026-T5")).toEqual(periodoDe("temporada", ms("2026-10-22T08:00:00Z")));
  });

  it("rechaza lo que no es la clave de un periodo de ese tipo", () => {
    expect(() => periodoDeClave("semana", "2026-10-20")).toThrow();   // un martes
    expect(() => periodoDeClave("semana", "2026-02-30")).toThrow();
    expect(() => periodoDeClave("semana", "2026-10")).toThrow();
    expect(() => periodoDeClave("mes", "2026-13")).toThrow();
    expect(() => periodoDeClave("mes", "2026-00")).toThrow();
    expect(() => periodoDeClave("mes", "2026-T5")).toThrow();
    expect(() => periodoDeClave("temporada", "2026-T7")).toThrow();
    expect(() => periodoDeClave("temporada", "2026-T0")).toThrow();
    expect(() => periodoDeClave("temporada", "2026-10")).toThrow();
    expect(() => periodoDeClave("temporada", "")).toThrow();
  });
});

describe("periodoAnterior", () => {
  it("retrocede un periodo, también al cambiar de año", () => {
    expect(periodoAnterior("temporada", "2027-T1")).toBe("2026-T6");
    expect(periodoAnterior("temporada", "2026-T5")).toBe("2026-T4");
    expect(periodoAnterior("mes", "2027-01")).toBe("2026-12");
    expect(periodoAnterior("mes", "2026-03")).toBe("2026-02");
    expect(periodoAnterior("semana", "2026-10-19")).toBe("2026-10-12");
    expect(periodoAnterior("semana", "2027-01-04")).toBe("2026-12-28");
  });
});

describe("semanaDeFecha", () => {
  it("la clave de la semana de una fecha", () => {
    expect(semanaDeFecha("2026-11-01")).toBe("2026-10-26");   // domingo
    expect(semanaDeFecha("2026-10-26")).toBe("2026-10-26");   // lunes
    expect(semanaDeFecha("2026-10-21")).toBe("2026-10-19");
  });
});
