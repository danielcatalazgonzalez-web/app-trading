import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { filaCompeticion, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos, token } from "./ayudas";

/**
 * Rehace el recuento del percentil desde las sesiones, como la migración 0016: las pruebas que meten exámenes a mano
 * (sin pasar por su cierre) lo necesitan.
 */
async function recontarVentajas(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ventajas_examen"),
    env.DB.prepare(`INSERT INTO ventajas_examen (nivel, tamano, ventaja, n)
                    SELECT nivel, tamano, ROUND(ventaja, 2), COUNT(*) FROM sesiones
                    WHERE tipo = 'examen' AND completa = 1 AND ventaja IS NOT NULL GROUP BY nivel, tamano, ROUND(ventaja, 2)`),
  ]);
}

it("posición con 50 exámenes comparables (empates a la mitad) y aislamiento entre usuarios", async () => {
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('otros', 0, '2020-01-01') ON CONFLICT DO NOTHING").run();
  const ahora = new Date().toISOString();
  const examen = (nivel: number, tamano: number, completa: number, ventaja: number) => env.DB.prepare(
    "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, ventaja) VALUES (?, 'otros', 'examen', ?, '{}', ?, ?, 'terminada', ?, ?)",
  ).bind(crypto.randomUUID(), nivel, ahora, tamano, completa, ventaja);
  await env.DB.batch(Array.from({ length: 50 }, (_, i) => examen(2, 30, 1, (i + 1) / 100)));
  // uno incompleto y dos de antes del examen igual para todos, de otro tamaño o de otro nivel: no cuentan
  await env.DB.batch([examen(2, 30, 0, 0.9), examen(2, 60, 1, 0.9), examen(1, 30, 1, 0.9)]);

  await retirarCatalogo();
  await sembrarCompletos(Array.from({ length: 40 }, (_, i) => filaCompeticion(i + 1, { dificultad: "dificil" })));
  const t = await token();
  const e = await nuevoExamen(t);
  for (const s of e.setups) await responder(t, e.id, s, "compra");
  await env.DB.prepare("UPDATE sesiones SET ventaja = 0.255 WHERE id = ?").bind(e.id).run();   // ventaja fijada para la prueba
  await recontarVentajas();
  const rev = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
  // el recuento va por centésimas de R (auditoría del 2026-11-04, §3.3.3): 0,255 empata con el de 0,26; 25 por
  // debajo y ese empate, a la mitad: (25 + 0,5) / 50 = 51 %
  expect(rev.posicion).toEqual({ percentil: 51, comparables: 50 });
  expect((await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: await token() })).status).toBe(404);
});

it("el recuento del percentil se suma al cerrar un examen completo y se resta al borrar la cuenta", async () => {
  await retirarCatalogo();
  await env.DB.prepare("DELETE FROM ventajas_examen").run();
  await sembrarCompletos(Array.from({ length: 60 }, (_, i) => filaCompeticion(5000 + i, { dificultad: "dificil" })));
  const total = async () => (await env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM ventajas_examen WHERE nivel = 2 AND tamano = 30")
    .first<{ n: number }>())!.n;
  const [a, b] = [await token(), await token()];
  for (const t of [a, b]) {
    const e = await nuevoExamen(t);
    for (const s of e.setups) expect((await responder(t, e.id, s, "compra")).status).toBe(201);
  }
  expect(await total()).toBe(2);
  // uno incompleto no suma
  const c = await token();
  await retirarCatalogo();
  await sembrarCompletos(Array.from({ length: 30 }, (_, i) => filaCompeticion(6000 + i, { dificultad: "dificil" })));
  const incompleto = await nuevoExamen(c);
  await responder(c, incompleto.id, incompleto.setups[0], "compra");
  expect((await pedir("POST", `/api/sesiones/${incompleto.id}/terminar`, { token: c })).status).toBe(200);
  expect(await total()).toBe(2);
  expect((await pedir("DELETE", "/api/cuenta", { token: a })).status).toBe(204);
  expect(await total()).toBe(1);
});
