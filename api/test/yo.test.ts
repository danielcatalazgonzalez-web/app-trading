import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { decodificarSub, fila, nuevaSesion, pedir, responder, sembrarCompletos, token } from "./ayudas";

it("/yo cuenta las respuestas y la edad; PUT /yo la confirma", async () => {
  const t = await token();
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ anonimo: false, respondidos: 0, mayorEdad: false });
  expect((await pedir("PUT", "/api/yo", { token: t, cuerpo: { mayorEdad: true } })).status).toBe(204);
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ mayorEdad: true });
  expect((await pedir("PUT", "/api/yo", { token: t, cuerpo: { mayorEdad: false } })).status).toBe(400);
});

it("el invitado también confirma la edad, igual que la cuenta, y la fecha no cambia al repetirlo", async () => {
  const inv = await token({ proveedor: "anonymous" });
  expect(await (await pedir("GET", "/api/yo", { token: inv })).json()).toMatchObject({ anonimo: true, mayorEdad: false });
  expect((await pedir("PUT", "/api/yo", { token: inv, cuerpo: { mayorEdad: true } })).status).toBe(204);
  expect(await (await pedir("GET", "/api/yo", { token: inv })).json()).toMatchObject({ anonimo: true, mayorEdad: true });
  const leer = () => env.DB.prepare("SELECT mayor_edad FROM usuarios WHERE id = ?").bind(decodificarSub(inv)).first<{ mayor_edad: string }>();
  const primera = (await leer())!.mayor_edad;
  expect(primera).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect((await pedir("PUT", "/api/yo", { token: inv, cuerpo: { mayorEdad: true } })).status).toBe(204);
  expect((await leer())!.mayor_edad).toBe(primera);
  expect((await pedir("PUT", "/api/yo", { token: inv, cuerpo: { mayorEdad: false } })).status).toBe(400);
});

it("respondidos sube con cada respuesta", async () => {
  await sembrarCompletos(Array.from({ length: 4 }, (_, i) => fila(i + 700)));
  const t = await token();
  const s = await nuevaSesion(t, { tamano: 2 });
  await responder(t, s.id, s.setups[0], "entraria");
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ respondidos: 1 });
});
