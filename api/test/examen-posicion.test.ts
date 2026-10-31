import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { fila, nuevoExamen, pedir, responder, sembrarCompletos, token } from "./ayudas";

it("posición con 50 exámenes comparables (empates a la mitad) y aislamiento entre usuarios", async () => {
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('otros', 0, '2020-01-01') ON CONFLICT DO NOTHING").run();
  const ahora = new Date().toISOString();
  const examen = (nivel: number, tamano: number, completa: number, ventaja: number) => env.DB.prepare(
    "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, ventaja) VALUES (?, 'otros', 'examen', ?, '{}', ?, ?, 'terminada', ?, ?)",
  ).bind(crypto.randomUUID(), nivel, ahora, tamano, completa, ventaja);
  await env.DB.batch(Array.from({ length: 50 }, (_, i) => examen(2, 30, 1, (i + 1) / 100)));
  // uno incompleto y dos de antes del examen igual para todos, de otro tamaño o de otro nivel: no cuentan
  await env.DB.batch([examen(2, 30, 0, 0.9), examen(2, 60, 1, 0.9), examen(1, 30, 1, 0.9)]);

  await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(i + 1, { dificultad: "dificil" })));
  const t = await token();
  const e = await nuevoExamen(t);
  for (const s of e.setups) await responder(t, e.id, s, "compra");
  await env.DB.prepare("UPDATE sesiones SET ventaja = 0.255 WHERE id = ?").bind(e.id).run();   // ventaja fijada para la prueba
  const rev = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
  expect(rev.posicion).toEqual({ percentil: 50, comparables: 50 });
  expect((await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: await token() })).status).toBe(404);
});
