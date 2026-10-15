import { describe, expect, it } from "vitest";
import { fechaHistorial } from "./fecha";

describe("fecha de los historiales", () => {
  it("la misma en exámenes y retos: día, mes corto, año y hora («15 oct 2026, 21:55»)", () => {
    expect(fechaHistorial("2026-10-15T19:55:00Z")).toMatch(/^\d{1,2} [a-z]{3,4} 2026, \d{2}:\d{2}$/);
  });
});
