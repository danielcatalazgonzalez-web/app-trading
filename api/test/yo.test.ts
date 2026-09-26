import { expect, it } from "vitest";
import { fila, nuevaSesion, pedir, responder, sembrarCompletos, token } from "./ayudas";

it("/yo cuenta las respuestas y la edad; PUT /yo solo para registrados", async () => {
  const t = await token();
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ anonimo: false, respondidos: 0, mayorEdad: false });
  expect((await pedir("PUT", "/api/yo", { token: t, cuerpo: { mayorEdad: true } })).status).toBe(204);
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ mayorEdad: true });
  const r = await pedir("PUT", "/api/yo", { token: await token({ proveedor: "anonymous" }), cuerpo: { mayorEdad: true } });
  expect(r.status).toBe(403);
  expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
  expect((await pedir("PUT", "/api/yo", { token: t, cuerpo: { mayorEdad: false } })).status).toBe(400);
});

it("respondidos sube con cada respuesta", async () => {
  await sembrarCompletos(Array.from({ length: 4 }, (_, i) => fila(i + 700)));
  const t = await token();
  const s = await nuevaSesion(t, { tamano: 2 });
  await responder(t, s.id, s.setups[0], "entraria");
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ respondidos: 1 });
});
