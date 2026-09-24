import { afterEach, describe, expect, it, vi } from "vitest";
import { crearAccesoLocal } from "./local";

describe("acceso local (Google de mentira)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("guarda un id propio en el dispositivo y reutiliza el pase mientras vale", async () => {
    const peticiones: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      peticiones.push(JSON.parse(init.body as string));
      return Response.json({ token: `pase-${peticiones.length}` });
    });
    const acceso = crearAccesoLocal();
    await acceso.iniciar();
    const sub = localStorage.getItem("acceso-local-sub");
    expect(sub).toMatch(/^[0-9a-f]{32}$/);
    expect(await acceso.pase(false)).toBe("pase-1");
    expect(await acceso.pase(false)).toBe("pase-1");
    expect(await acceso.pase(true)).toBe("pase-2");
    expect(peticiones).toEqual([{ sub }, { sub }]);
    expect(await acceso.tokenTurnstile(document.createElement("div"))).toBe("local");
  });
});
