import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { crearApp } from "../src/app";
import { clavesPrueba, pedir, turnstilePrueba } from "./ayudas";

it("reenvía /__/auth/* a firebaseapp.com sin cookies ni pases", async () => {
  const vistos: Request[] = [];
  const app = crearApp({ claves: clavesPrueba, verificarTurnstile: turnstilePrueba,
    fetchExterno: async (r) => { vistos.push(r as Request); return new Response("ok", { status: 200 }); } });
  const r = await pedir("GET", "/__/auth/handler?apiKey=x", { cabeceras: { Cookie: "a=b", Authorization: "Bearer y", "Accept-Language": "es" } }, app);
  expect(r.status).toBe(200);
  expect(await r.text()).toBe("ok");
  expect(vistos[0].url).toBe(`https://${env.FIREBASE_PROYECTO}.firebaseapp.com/__/auth/handler?apiKey=x`);
  expect(vistos[0].headers.get("Cookie")).toBeNull();
  expect(vistos[0].headers.get("Authorization")).toBeNull();
  expect(vistos[0].headers.get("Accept-Language")).toBe("es");
});

it("solo GET y POST; lo demás, 405", async () => {
  const app = crearApp({ claves: clavesPrueba, verificarTurnstile: turnstilePrueba, fetchExterno: async () => new Response("ok") });
  expect((await pedir("DELETE", "/__/auth/handler", {}, app)).status).toBe(405);
});
