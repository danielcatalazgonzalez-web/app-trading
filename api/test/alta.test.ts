import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { pedir, token } from "./ayudas";

const contar = async (sub: string) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first<{ n: number }>())?.n;

describe("POST /api/alta", () => {
  it("con Turnstile válido da de alta (201); repetir no duplica (200)", async () => {
    const sub = crypto.randomUUID();
    const t = await token({ sub, alta: false, proveedor: "anonymous" });
    const r = await pedir("POST", "/api/alta", { token: t, cuerpo: { turnstile: "valido" } });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ id: sub, anonimo: true });
    expect((await pedir("POST", "/api/alta", { token: t, cuerpo: { turnstile: "valido" } })).status).toBe(200);
    expect((await pedir("GET", "/api/yo", { token: t })).status).toBe(200);
    expect(await contar(sub)).toBe(1);
  });

  it("con Turnstile no válido da 403 y no da de alta", async () => {
    const sub = crypto.randomUUID();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const r = await pedir("POST", "/api/alta", { token: await token({ sub, alta: false }), cuerpo: { turnstile: "falso" } });
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: "No se ha podido comprobar que no eres un robot", codigo: "turnstile" });
      expect(await contar(sub)).toBe(0);
      expect(String(aviso.mock.calls[0][0])).toContain('"estado":403');
    } finally {
      aviso.mockRestore();
    }
  });

  it("sin token de Turnstile da 400", async () => {
    const r = await pedir("POST", "/api/alta", { token: await token({ alta: false }), cuerpo: {} });
    expect(r.status).toBe(400);
  });

  it("sin pase de Firebase da 401", async () => {
    expect((await pedir("POST", "/api/alta", { cuerpo: { turnstile: "valido" } })).status).toBe(401);
  });
});
