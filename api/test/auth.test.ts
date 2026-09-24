import { env } from "cloudflare:workers";
import { createRemoteJWKSet, customFetch, errors } from "jose";
import { describe, expect, it, vi } from "vitest";
import { crearApp } from "../src/app";
import { SQL_ALTA_USUARIO, URL_CLAVES } from "../src/auth";
import { limitadorLleno, otraClavePrivada, pedir, token } from "./ayudas";

describe("autenticación", () => {
  it("sin token da 401", async () => {
    const r = await pedir("GET", "/api/yo");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Falta el token de sesión", codigo: "token" });
  });

  it("con un token válido devuelve el usuario y lo guarda una sola vez", async () => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    const r = await pedir("GET", "/api/yo", { token: t });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ id: sub, anonimo: true });
    await pedir("GET", "/api/yo", { token: t });
    const fila = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first<{ n: number }>();
    expect(fila?.n).toBe(1);
  });

  it("una cuenta de Google no es anónima", async () => {
    const r = await pedir("GET", "/api/yo", { token: await token({ proveedor: "google.com" }) });
    expect((await r.json() as { anonimo: boolean }).anonimo).toBe(false);
  });

  it.each([
    ["caducado", { caduca: Math.floor(Date.now() / 1000) - 60 }],
    ["de otro proyecto", { proyecto: "otro-proyecto" }],
    ["firmado con otra clave", { clave: otraClavePrivada }],
  ])("un token %s da 401", async (_nombre, opciones) => {
    const r = await pedir("GET", "/api/yo", { token: await token(opciones) });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Token no válido", codigo: "token" });
  });

  it("un token alterado da 401", async () => {
    const [cabecera, , firma] = (await token()).split(".");
    const falso = btoa(JSON.stringify({ sub: "intruso", aud: env.FIREBASE_PROYECTO })).replace(/=+$/, "");
    const r = await pedir("GET", "/api/yo", { token: `${cabecera}.${falso}.${firma}` });
    expect(r.status).toBe(401);
  });

  it("un token sin firma (alg none) da 401", async () => {
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    const sinFirma = `${b64({ alg: "none" })}.${b64({ sub: "x", aud: env.FIREBASE_PROYECTO })}.`;
    const r = await pedir("GET", "/api/yo", { token: sinFirma });
    expect(r.status).toBe(401);
  });

  it.each([
    ["un fallo de red", new TypeError("fetch failed")],
    ["un tiempo agotado", new errors.JWKSTimeout()],
  ])("si no se pueden obtener las claves por %s da 503", async (_nombre, fallo) => {
    const sinRed = crearApp({ claves: async () => { throw fallo; } });
    const r = await pedir("GET", "/api/yo", { token: await token() }, sinRed);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "El servicio de acceso no responde; inténtalo en un momento", codigo: "acceso_caido" });
  });

  it.each([
    ["un error 503", () => new Response("", { status: 503 })],
    ["una redirección", () => new Response(null, { status: 302, headers: { Location: "https://otro.example" } })],
    ["algo que no es JSON", () => new Response("<html>caído</html>", { status: 200 })],
  ])("si Google responde con %s da 503", async (_nombre, respuesta) => {
    const claves = createRemoteJWKSet(new URL(URL_CLAVES), { [customFetch]: async () => respuesta() });
    const r = await pedir("GET", "/api/yo", { token: await token() }, crearApp({ claves }));
    expect(r.status).toBe(503);
  });

  it("demasiadas peticiones de un usuario dan 429 sin darlo de alta", async () => {
    const sub = crypto.randomUUID();
    const claves: string[] = [];
    const r = await pedir("GET", "/api/yo", { token: await token({ sub }), entorno: { LIMITE_USUARIO: limitadorLleno(claves) } });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("60");
    expect(claves).toEqual([`usuario:${sub}`]);
    const fila = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first<{ n: number }>();
    expect(fila?.n).toBe(0);
  });

  it("dar de alta a un usuario que ya existe no escribe en la base de datos", async () => {
    const sub = crypto.randomUUID();
    const alta = () => env.DB.prepare(SQL_ALTA_USUARIO).bind(sub, 1, new Date().toISOString()).run();
    expect((await alta()).meta.changes).toBe(1);
    expect((await alta()).meta.changes).toBe(0);
  });

  it("un token no válido queda registrado sin el token", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const t = await token({ proyecto: "otro-proyecto" });
      await pedir("GET", "/api/yo", { token: t });
      const lineas = aviso.mock.calls.map((c) => String(c[0])).join("\n");
      expect(lineas).toContain('"estado":401');
      expect(lineas).not.toContain(t.split(".")[1]);
    } finally {
      aviso.mockRestore();
    }
  });
});
