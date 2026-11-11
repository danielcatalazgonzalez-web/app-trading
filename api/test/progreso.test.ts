import type { DecisionRevelada } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decodificarSub, fila, filaCompeticion, nuevaSesion, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos, token } from "./ayudas";

describe("repaso: resultado de un setup", () => {
  it("no con el examen abierto; sí cerrado y respondido; en Entrenamiento solo lo respondido", async () => {
    await sembrarCompletos(Array.from({ length: 80 }, (_, i) => (i < 40 ? filaCompeticion : fila)(i + 1, { dificultad: "dificil" })));
    const t = await token();
    const e = await nuevoExamen(t);
    await responder(t, e.id, e.setups[0], "compra");
    expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[0]}/resultado`, { token: t })).status).toBe(404);
    await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t });
    const r = await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[0]}/resultado`, { token: t });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ compra: { r: 1.17 }, direccion: "compra" });
    // sin responder, ni con el examen cerrado
    expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[1]}/resultado`, { token: t })).status).toBe(404);
    // ajeno
    expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[0]}/resultado`, { token: await token() })).status).toBe(404);
    const s = await nuevaSesion(t, { tamano: 2 });
    expect((await pedir("GET", `/api/sesiones/${s.id}/setups/${s.setups[0]}/resultado`, { token: t })).status).toBe(404);
    await responder(t, s.id, s.setups[0], "dudo");
    expect((await pedir("GET", `/api/sesiones/${s.id}/setups/${s.setups[0]}/resultado`, { token: t })).status).toBe(200);
  });
});

describe("decisiones reveladas para el progreso", () => {
  it("solo reveladas, la primera por setup, con categorías y versión", async () => {
    await retirarCatalogo();   // así el examen solo ve los 30 difíciles de aquí
    await sembrarCompletos([...Array.from({ length: 80 }, (_, i) => fila(i + 100)), ...Array.from({ length: 30 }, (_, i) => filaCompeticion(i + 200, { dificultad: "dificil" }))]);
    const t = await token();
    const sub = decodificarSub(t);
    const s = await nuevaSesion(t, { tamano: 2, filtros: { dificultades: ["facil"] } });
    for (const x of s.setups) await responder(t, s.id, x, "entraria");
    // la misma decisión otra vez en otra sesión (más tarde): no cuenta
    const otra = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 1)")
      .bind(otra, sub, new Date().toISOString()).run();
    await env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'no_entraria', 1.17, -1.03, ?)")
      .bind(sub, otra, s.setups[0], new Date().toISOString()).run();
    const e = await nuevoExamen(t);
    await responder(t, e.id, e.setups[0], "compra");   // examen abierto: no sale

    const pagina = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: t })).json();
    expect(pagina.decisiones.map((d: DecisionRevelada) => d.setup)).toEqual(s.setups);
    expect(pagina.decisiones[0]).toMatchObject({ nivel: 1, decision: "entraria", direccion: "compra", rCompra: 1.17,
      categorias: { activo: "xauusd", estrategia: "rebote_rsi", dificultad: "facil" } });
    expect(pagina).toMatchObject({ siguiente: null, version: 0 });

    await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t });
    const tras = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: t })).json();
    expect(tras.version).toBe(1);
    expect(tras.decisiones.map((d: DecisionRevelada) => d.setup)).toContain(e.setups[0]);
    const desde = await (await pedir("GET", `/api/progreso/decisiones?desde=${pagina.decisiones[1].id}`, { token: t })).json();
    expect(desde.decisiones.map((d: DecisionRevelada) => d.setup)).toEqual([e.setups[0]]);
  });

  it("solo para registrados", async () => {
    expect((await pedir("GET", "/api/progreso/decisiones?desde=0", { token: await token({ proveedor: "anonymous" }) })).status).toBe(403);
  });
});

describe("historial de exámenes", () => {
  it("de 20 en 20, del más reciente al más antiguo, con veredicto e incompleto", async () => {
    const t = await token();
    const sub = decodificarSub(t);
    await env.DB.batch(Array.from({ length: 25 }, (_, i) => env.DB.prepare(
      "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, revision) VALUES (?, ?, 'examen', 1, '{}', ?, 30, 'terminada', ?, ?)",
    ).bind(crypto.randomUUID(), sub, new Date(Date.UTC(2026, 8, 1, 0, i)).toISOString(), i % 2,
      JSON.stringify({ veredicto: { estado: "rojo", ventaja: -0.1, p: 0.6, n: 30, operaciones: 12 } }))));
    const p1 = await (await pedir("GET", "/api/examenes", { token: t })).json();
    expect(p1).toHaveLength(20);
    expect(p1[0]).toMatchObject({ nivel: 1, tamano: 30, estado: "terminada", completa: false, respondidas: 0,
      veredicto: { estado: "rojo", ventaja: -0.1, p: 0.6 } });
    expect(p1[0].creada > p1[19].creada).toBe(true);
    const p2 = await (await pedir("GET", `/api/examenes?antes=${encodeURIComponent(p1[19].creada)}`, { token: t })).json();
    expect(p2).toHaveLength(5);
  });

  it("solo para registrados", async () => {
    expect((await pedir("GET", "/api/examenes", { token: await token({ proveedor: "anonymous" }) })).status).toBe(403);
  });
});
