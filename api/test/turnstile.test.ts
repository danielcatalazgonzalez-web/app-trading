import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { URL_SITEVERIFY, crearVerificadorTurnstile } from "../src/turnstile";

const conSecreto = { ...env, TURNSTILE_SECRETO: "secreto", ORIGEN_APP: "https://app.ejemplo" };

function fetchFalso(respuesta: unknown, registro: { url?: string; datos?: FormData } = {}) {
  return (async (url: string, init: RequestInit) => {
    registro.url = url;
    registro.datos = init.body as FormData;
    return Response.json(respuesta);
  }) as unknown as typeof fetch;
}

describe("verificación de Turnstile", () => {
  it("acepta un token válido para la acción «alta» emitido en nuestra web", async () => {
    const registro: { url?: string; datos?: FormData } = {};
    const verificar = crearVerificadorTurnstile(fetchFalso({ success: true, action: "alta", hostname: "app.ejemplo" }, registro));
    expect(await verificar("tok", "203.0.113.5", conSecreto)).toBe(true);
    expect(registro.url).toBe(URL_SITEVERIFY);
    expect(registro.datos?.get("secret")).toBe("secreto");
    expect(registro.datos?.get("response")).toBe("tok");
    expect(registro.datos?.get("remoteip")).toBe("203.0.113.5");
  });

  it.each([
    ["no es válido", { success: false, action: "alta", hostname: "app.ejemplo" }],
    ["es de otra acción", { success: true, action: "otra", hostname: "app.ejemplo" }],
    ["es de otra web", { success: true, action: "alta", hostname: "malvada.example" }],
  ])("rechaza un token que %s", async (_n, respuesta) => {
    expect(await crearVerificadorTurnstile(fetchFalso(respuesta))("tok", "1.2.3.4", conSecreto)).toBe(false);
  });

  it("sin secreto configurado, rechaza", async () => {
    const fallo = console.error;
    console.error = () => {};
    try {
      const verificar = crearVerificadorTurnstile(fetchFalso({ success: true, action: "alta", hostname: "app.ejemplo" }));
      expect(await verificar("tok", "1.2.3.4", { ...conSecreto, TURNSTILE_SECRETO: undefined })).toBe(false);
    } finally {
      console.error = fallo;
    }
  });

  it("si Cloudflare no responde, rechaza", async () => {
    const sinRed = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    expect(await crearVerificadorTurnstile(sinRed)("tok", "1.2.3.4", conSecreto)).toBe(false);
  });
});
