import { describe, expect, it } from "vitest";
import produccion from "../src/indice";
import local from "../src/indice-local";
import { pedir } from "./ayudas";

describe("entradas del Worker", () => {
  it("la entrada de producción no tiene el Google de mentira", async () => {
    const r = await pedir("POST", "/api/dev/token", { cuerpo: { sub: "abcdefgh12" } }, produccion);
    expect(r.status).toBe(404);
  });

  it("la entrada local firma pases, acepta el Turnstile «local» y deja usar la API", async () => {
    const sub = `local-${crypto.randomUUID()}`;
    const r = await pedir("POST", "/api/dev/token", { cuerpo: { sub } }, local);
    expect(r.status).toBe(200);
    const { token } = await r.json() as { token: string };
    expect((await pedir("GET", "/api/yo", { token }, local)).status).toBe(403);   // aún sin alta
    expect((await pedir("POST", "/api/alta", { token, cuerpo: { turnstile: "local" } }, local)).status).toBe(201);
    const yo = await pedir("GET", "/api/yo", { token }, local);
    expect(await yo.json()).toMatchObject({ id: sub, anonimo: true, respondidos: 0 });
  });

  it("la entrada local rechaza un Turnstile que no sea «local»", async () => {
    const { token } = await (await pedir("POST", "/api/dev/token", { cuerpo: { sub: `local-${crypto.randomUUID()}` } }, local)).json() as { token: string };
    expect((await pedir("POST", "/api/alta", { token, cuerpo: { turnstile: "otro" } }, local)).status).toBe(403);
  });

  it("la entrada local no firma pases para ids raros", async () => {
    expect((await pedir("POST", "/api/dev/token", { cuerpo: { sub: "X!" } }, local)).status).toBe(400);
  });
});

describe("Google de mentira: registro y cuentas por email (solo local)", () => {
  it("firma pases con otro proveedor y email", async () => {
    const sub = `local-${crypto.randomUUID()}`;
    const { token } = await (await pedir("POST", "/api/dev/token", { cuerpo: { sub, proveedor: "google.com", email: "a@prueba.local" } }, local)).json() as { token: string };
    await pedir("POST", "/api/alta", { token, cuerpo: { turnstile: "local" } }, local);
    expect(await (await pedir("GET", "/api/yo", { token }, local)).json()).toMatchObject({ id: sub, anonimo: false });
  });

  it("vincular, entrar y olvidar un email", async () => {
    const email = `${crypto.randomUUID()}@prueba.local`;
    const cuenta = (cuerpo: unknown) => pedir("POST", "/api/dev/cuenta", { cuerpo }, local).then((r) => r.json());
    expect(await cuenta({ accion: "entrar", email })).toEqual({ sub: null, existente: false });
    expect(await cuenta({ accion: "vincular", email, sub: "primero-123" })).toEqual({ sub: "primero-123", existente: false });
    expect(await cuenta({ accion: "vincular", email, sub: "segundo-456" })).toEqual({ sub: "primero-123", existente: true });
    expect(await cuenta({ accion: "entrar", email })).toEqual({ sub: "primero-123", existente: true });
    expect(await cuenta({ accion: "olvidar", email })).toEqual({ sub: null, existente: false });
    expect(await cuenta({ accion: "entrar", email })).toEqual({ sub: null, existente: false });
  });

  it("producción no tiene /api/dev/cuenta", async () => {
    const r = await pedir("POST", "/api/dev/cuenta", { cuerpo: { accion: "entrar", email: "a@prueba.local" } }, produccion);
    expect(r.status).toBe(404);
  });
});

describe("medidas de la simulación de carga (solo local)", () => {
  const numero = (r: Response, nombre: string) => Number(r.headers.get(`x-medida-${nombre}`));

  it("cada respuesta de la API dice lo que gastó de D1 y R2, y /api/dev/medidas lo suma", async () => {
    expect((await pedir("DELETE", "/api/dev/medidas", {}, local)).status).toBe(200);
    const { token } = await (await pedir("POST", "/api/dev/token", { cuerpo: { sub: `local-${crypto.randomUUID()}` } }, local)).json() as { token: string };
    const alta = await pedir("POST", "/api/alta", { token, cuerpo: { turnstile: "local" } }, local);
    expect(alta.status).toBe(201);
    expect(numero(alta, "consultas")).toBeGreaterThan(0);
    expect(numero(alta, "escritas")).toBeGreaterThan(0);   // la fila del usuario y sus índices
    const yo = await pedir("GET", "/api/yo", { token }, local);
    expect(numero(yo, "leidas")).toBeGreaterThan(0);
    for (const nombre of ["r2a", "r2b"]) expect(Number.isInteger(numero(yo, nombre))).toBe(true);
    const total = await (await pedir("GET", "/api/dev/medidas", {}, local)).json() as Record<string, number>;
    expect(total).toMatchObject({ peticiones: 2, pasadasTarea: 0 });   // los /api/dev/* no cuentan
    expect(total.escritas).toBe(numero(alta, "escritas") + numero(yo, "escritas"));
    expect(total.leidas).toBe(numero(alta, "leidas") + numero(yo, "leidas"));
    const cero = await (await pedir("DELETE", "/api/dev/medidas", {}, local)).json() as Record<string, number>;
    expect(cero).toEqual({ peticiones: 0, consultas: 0, leidas: 0, escritas: 0, r2A: 0, r2B: 0, pasadasTarea: 0 });
  });

  it("producción ni mide ni tiene /api/dev/medidas", async () => {
    expect((await pedir("GET", "/api/dev/medidas", {}, produccion)).status).toBe(404);
    const r = await pedir("GET", "/api/yo", {}, produccion);
    expect(r.headers.get("x-medida-consultas")).toBeNull();
  });
});
