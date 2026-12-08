import { env } from "cloudflare:workers";
import { createRemoteJWKSet, customFetch, errors } from "jose";
import { describe, expect, it, vi } from "vitest";
import { SQL_ALTA, URL_CLAVES } from "../src/auth";
import { appConClaves, limitadorLleno, otraClavePrivada, pedir, token } from "./ayudas";

describe("autenticación", () => {
  it("sin token da 401", async () => {
    const r = await pedir("GET", "/api/yo");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Falta el token de sesión", codigo: "token" });
  });

  it("sin alta, la API responde 403 sin_alta", async () => {
    const r = await pedir("GET", "/api/yo", { token: await token({ alta: false }) });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "Falta dar de alta la cuenta", codigo: "sin_alta" });
  });

  it("con alta, devuelve el usuario", async () => {
    const sub = crypto.randomUUID();
    const r = await pedir("GET", "/api/yo", { token: await token({ sub }) });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ id: sub, anonimo: false });
  });

  it("si la cuenta anónima pasa a ser de Google, se actualiza", async () => {
    const sub = crypto.randomUUID();
    await token({ sub, proveedor: "anonymous" });   // alta como anónima
    const r = await pedir("GET", "/api/yo", { token: await token({ sub, proveedor: "google.com", alta: false }) });
    expect(await r.json()).toMatchObject({ id: sub, anonimo: false });
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ anonimo: 0 });
  });

  // Un pase vale una hora: tras vincular Google, una petición que salió con el pase anónimo (otra pestaña, una lenta o
  // repetida) puede llegar después de las del pase nuevo, que ya trae la identidad aunque aún diga «anonymous».
  it("un pase viejo de invitado que llega después no devuelve a invitada la cuenta ya registrada", async () => {
    const sub = crypto.randomUUID();
    const viejo = await token({ sub, proveedor: "anonymous" });   // alta como invitado, con el pase de entonces
    const nuevo = await token({ sub, proveedor: "anonymous", identidades: { "google.com": ["123"] }, alta: false });
    expect((await pedir("GET", "/api/yo", { token: nuevo })).status).toBe(200);
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ anonimo: 0 });
    const r = await pedir("GET", "/api/yo", { token: viejo });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ id: sub, anonimo: true });   // la petición se atiende como dice su pase
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ anonimo: 0 });
  });

  it("una cuenta anónima ya vinculada a Google no es anónima aunque el pase aún diga «anonymous»", async () => {
    const t = await token({ proveedor: "anonymous", identidades: { "google.com": ["123"], email: ["a@b.c"] } });
    expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ anonimo: false });
  });

  // Firebase no deja activar el enlace por email sin activar también la contraseña: una cuenta creada con
  // contraseña llamando a Firebase a mano trae el email sin verificar y no cuenta como registrada.
  it.each([
    ["con contraseña y el email sin verificar", { proveedor: "password", identidades: { email: ["a@b.c"] }, emailVerificado: false }, true],
    ["con contraseña sin la reclamación email_verified", { proveedor: "password", identidades: { email: ["a@b.c"] } }, true],
    ["anónima vinculada a un email sin verificar", { proveedor: "anonymous", identidades: { email: ["a@b.c"] }, emailVerificado: false }, true],
    ["del enlace por email (verificado)", { proveedor: "password", identidades: { email: ["a@b.c"] }, emailVerificado: true }, false],
    ["anónima vinculada al enlace por email", { proveedor: "anonymous", identidades: { email: ["a@b.c"] }, emailVerificado: true }, false],
  ])("una cuenta %s: anónima = %s", async (_nombre, opciones, anonima) => {
    const sub = crypto.randomUUID();
    await token({ sub, proveedor: "anonymous" });   // alta como invitado
    const r = await pedir("GET", "/api/yo", { token: await token({ sub, ...opciones, alta: false }) });
    expect(await r.json()).toMatchObject({ id: sub, anonimo: anonima });
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ anonimo: anonima ? 1 : 0 });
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
    // el caducado, con su propio código: es uso normal y el registro no apunta su IP (auditoría del 2026-11-04, §3.1.2)
    expect(await r.json()).toEqual(_nombre === "caducado"
      ? { error: "El pase ha caducado", codigo: "token_caducado" } : { error: "Token no válido", codigo: "token" });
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
    const sinRed = appConClaves(async () => { throw fallo; });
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
    const r = await pedir("GET", "/api/yo", { token: await token() }, appConClaves(claves));
    expect(r.status).toBe(503);
  });

  it("demasiadas peticiones de un usuario dan 429 sin darlo de alta", async () => {
    const sub = crypto.randomUUID();
    const claves: string[] = [];
    const r = await pedir("GET", "/api/yo", { token: await token({ sub, alta: false }), entorno: { LIMITE_USUARIO: limitadorLleno(claves) } });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("60");
    expect(claves).toEqual([`usuario:${sub}`]);
    const fila = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first<{ n: number }>();
    expect(fila?.n).toBe(0);
  });

  it("dar de alta a un usuario que ya existe no escribe en la base de datos", async () => {
    const sub = crypto.randomUUID();
    const alta = () => env.DB.prepare(SQL_ALTA).bind(sub, 1, new Date().toISOString()).run();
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
