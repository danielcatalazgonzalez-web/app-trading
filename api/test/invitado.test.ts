import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decodificarSub, fila, idPrueba, nuevaSesion, pedir, responder, sembrarCompletos, token } from "./ayudas";

const invitado = () => token({ proveedor: "anonymous" });

describe("invitado: lo que no puede hacer", () => {
  it.each([
    [{ nivel: 2 }], [{ filtros: { dificultades: ["dificil"] } }],
    [{ filtros: { activos: ["xauusd", "eurusd"] } }], [{ filtros: { estilos: ["intradia", "swing"] } }],
    [{ filtros: { dificultades: ["facil", "media"] } }], [{ filtros: { tendencias: ["alcista"] } }],
    [{ filtros: { volatilidades: ["alta"] } }], [{ filtros: { sesiones: ["londres"] } }], [{ filtros: { estrategias: ["rebote_rsi"] } }],
  ])("el invitado no puede %j → 403 solo_registrados", async (extra) => {
    const r = await pedir("POST", "/api/sesiones", { token: await invitado(), cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 10, ...extra } });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
  });

  it("el invitado no puede hacer exámenes → 403 solo_registrados", async () => {
    const r = await pedir("POST", "/api/sesiones", { token: await invitado(), cuerpo: { tipo: "examen" } });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
  });

  it("con un activo, un estilo y dificultad fácil sí puede", async () => {
    await sembrarCompletos(Array.from({ length: 5 }, (_, i) => fila(i + 900)));
    const s = await nuevaSesion(await invitado(), { tamano: 3, filtros: { activos: ["xauusd"], estilos: ["intradia"], dificultades: ["facil"] } });
    expect(s.setups.length).toBeGreaterThan(0);
  });
});

describe("invitado: 20 setups en total, en sesiones de 10 como mucho", () => {
  it("cada sesión es de 10 como mucho, se recorta a lo que le queda y a los 20 se corta, también en respuestas", async () => {
    await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(i + 1)));
    const t = await invitado();
    const a = await nuevaSesion(t, { tamano: 12 });
    expect(a.setups).toHaveLength(10);
    const b = await nuevaSesion(t, { tamano: 12 });   // abierta antes de responder nada: aún le quedan 20
    expect(b.setups).toHaveLength(10);
    for (const s of a.setups) expect((await responder(t, a.id, s, "entraria")).status).toBe(201);
    for (const s of b.setups.slice(0, 5)) expect((await responder(t, b.id, s, "dudo")).status).toBe(201);
    const c = await nuevaSesion(t, { tamano: 12 });
    expect(c.setups).toHaveLength(5);   // le quedan 5
    for (const s of b.setups.slice(5)) expect((await responder(t, b.id, s, "dudo")).status).toBe(201);
    const r21 = await responder(t, c.id, c.setups[0], "dudo");
    expect(r21.status).toBe(403);
    expect(await r21.json()).toMatchObject({ codigo: "limite_invitado", error: "Has usado tus 20 setups de prueba" });
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 5 } });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "limite_invitado" });
  });

  it("las respuestas del reto diario no cuentan para los 20 (Review Focus 5)", async () => {
    await sembrarCompletos(Array.from({ length: 5 }, (_, i) => fila(i + 700)));
    const t = await invitado();
    const id = decodificarSub(t);
    const ahora = new Date().toISOString();
    const entrenar = crypto.randomUUID();
    const diario = crypto.randomUUID();
    const respuesta = (sesion: string, i: number) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'dudo', 1, -1, ?)",
    ).bind(id, sesion, idPrueba(800 + i), ahora);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 20)").bind(entrenar, id, ahora),
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(diario, id, ahora),
      ...Array.from({ length: 20 }, (_, i) => respuesta(entrenar, i)),
      ...Array.from({ length: 3 }, (_, i) => respuesta(diario, 20 + i)),
    ]);
    expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ respondidos: 20 });
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 5 } });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "limite_invitado" });
  });

  it("un registrado no tiene esos límites", async () => {
    await sembrarCompletos(Array.from({ length: 30 }, (_, i) => fila(i + 500)));
    const s = await nuevaSesion(await token(), { nivel: 2, tamano: 20, filtros: { dificultades: ["facil", "media", "dificil"] } });
    expect(s.setups).toHaveLength(20);
  });
});
