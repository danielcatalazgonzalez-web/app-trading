import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { fila, nuevaSesion, pedir, responder, sembrarCompletos, token } from "./ayudas";

it("posición con 50 exámenes comparables (empates a la mitad) y aislamiento entre usuarios", async () => {
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('otros', 0, '2020-01-01') ON CONFLICT DO NOTHING").run();
  const ahora = new Date().toISOString();
  await env.DB.batch(Array.from({ length: 50 }, (_, i) => env.DB.prepare(
    "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, ventaja) VALUES (?, 'otros', 'examen', 1, '{}', ?, 30, 'terminada', 1, ?)",
  ).bind(crypto.randomUUID(), ahora, (i + 1) / 100)));
  // uno incompleto y uno de otro tamaño: no cuentan
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, ventaja) VALUES (?, 'otros', 'examen', 1, '{}', ?, 30, 'terminada', 0, 0.9)")
    .bind(crypto.randomUUID(), ahora).run();
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, ventaja) VALUES (?, 'otros', 'examen', 1, '{}', ?, 60, 'terminada', 1, 0.9)")
    .bind(crypto.randomUUID(), ahora).run();

  await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(i + 1)));
  const t = await token();
  const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
  for (const s of e.setups) await responder(t, e.id, s, "entraria");
  await env.DB.prepare("UPDATE sesiones SET ventaja = 0.255 WHERE id = ?").bind(e.id).run();   // ventaja fijada para la prueba
  const rev = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
  expect(rev.posicion).toEqual({ percentil: 50, comparables: 50 });
  expect((await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: await token() })).status).toBe(404);
});
