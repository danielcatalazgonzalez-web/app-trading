/**
 * El aviso a una hora que no existe el día del cambio de hora de primavera (auditoría del 2026-11-04, §6.4.3; anexo,
 * bug #12): al oeste de UTC salía una hora antes (a la 01:30 en vez de a las 03:30); al este ya salía bien, justo después
 * del salto. Ahora, en todas las zonas, justo después del salto.
 */
import { describe, expect, it } from "vitest";
import { proximoInstante } from "../src";

const iso = (ms: number) => new Date(ms).toISOString();

describe("una hora que no existe por el cambio de hora", () => {
  it("al oeste de UTC sale justo después del salto, no una hora antes", () => {
    // Nueva York, 8-03-2026: a las 02:00 EST se pasa a las 03:00 EDT; las 02:30 no existen → las 03:30 EDT
    expect(iso(proximoInstante("America/New_York", "02:30", Date.UTC(2026, 2, 7, 12)))).toBe("2026-03-08T07:30:00.000Z");
    // Terranova, el mismo día: 02:00 NST (UTC−3:30) → 03:00 NDT (UTC−2:30) → las 03:30 NDT
    expect(iso(proximoInstante("America/St_Johns", "02:30", Date.UTC(2026, 2, 7, 12)))).toBe("2026-03-08T06:00:00.000Z");
  });

  it("al este de UTC sigue como estaba, y una hora normal no cambia", () => {
    expect(iso(proximoInstante("Europe/Madrid", "02:30", Date.UTC(2026, 2, 28, 12)))).toBe("2026-03-29T01:30:00.000Z");   // 03:30 CEST
    expect(iso(proximoInstante("America/New_York", "09:00", Date.UTC(2026, 2, 7, 15)))).toBe("2026-03-08T13:00:00.000Z");   // 09:00 EDT
    expect(iso(proximoInstante("America/New_York", "02:30", Date.UTC(2026, 2, 1, 12)))).toBe("2026-03-02T07:30:00.000Z");   // 02:30 EST
  });
});
