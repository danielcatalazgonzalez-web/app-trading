import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { MAX_POR_DIA } from "../src/limites";
import { despuesDe, fila, medirFilas, nuevaSesion, pedir, sembrarCompletos, sembrarFilas, sembrarMes, token } from "./ayudas";

async function preparar(i: number, activo: string, nivel: 1 | 2 = 1) {
  const f = fila(i, { activo });
  await sembrarCompletos([f]);
  const sub = crypto.randomUUID();
  const t = await token({ sub });
  const s = await nuevaSesion(t, { nivel, filtros: { activos: [activo] } });
  return { f, sub, t, s };
}

async function rellenar(sub: string, cuantas: number, haceMs: number) {
  const creada = new Date(Date.now() - haceMs).toISOString();
  for (let i = 0; i < cuantas; i += 100) {
    await env.DB.batch(Array.from({ length: Math.min(100, cuantas - i) }, (_, j) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, 'relleno', 1, 'dudo', 0, 0, ?)",
    ).bind(sub, `relleno-${sub}-${i + j}`, creada)));
  }
}

describe("POST /respuestas", () => {
  it("guarda la respuesta y solo entonces revela el resultado", async () => {
    const { f, t, s } = await preparar(6000, "resp1");
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "entraria" } });
    expect(r.status).toBe(201);
    // Entrenar no puntúa (spec del 2026-10-29, §4.6): solo el resultado
    expect(await r.json()).toEqual({ ...despuesDe(f), direccion: "compra" });
    const guardada = await env.DB.prepare("SELECT decision, nivel, r_compra, r_venta FROM respuestas WHERE sesion = ? AND setup = ?")
      .bind(s.id, f.id).first();
    expect(guardada).toEqual({ decision: "entraria", nivel: 1, r_compra: 1.17, r_venta: -1.03 });
  });

  it("no se puede responder dos veces el mismo setup", async () => {
    const { f, t, s } = await preparar(6100, "resp2");
    const cuerpo = { sesion: s.id, setup: f.id, decision: "no_entraria" };
    const primera = await pedir("POST", "/api/respuestas", { token: t, cuerpo });
    expect(primera.status).toBe(201);
    const otra = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { ...cuerpo, decision: "entraria" } });
    expect(otra.status).toBe(409);
    // la app puede haber perdido el 201: el reintento recibe la decisión guardada y el resultado (Entrenar no tiene puntos)
    expect(await otra.json()).toEqual({ error: "Este setup ya está respondido", codigo: "respondido", decision: "no_entraria",
                                        despues: { ...despuesDe(f), direccion: "compra" }, puntos: null });
  });

  it("con dos respuestas a la vez (doble clic) solo se guarda una", async () => {
    const { f, t, s } = await preparar(6150, "resp9");
    const cuerpo = { sesion: s.id, setup: f.id, decision: "entraria" };
    const estados = (await Promise.all([pedir("POST", "/api/respuestas", { token: t, cuerpo }),
                                        pedir("POST", "/api/respuestas", { token: t, cuerpo })])).map((r) => r.status).sort();
    expect(estados).toEqual([201, 409]);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it("una decisión de otro nivel da 400", async () => {
    const { f, t, s } = await preparar(6200, "resp3", 1);
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "compra" } });
    expect(r.status).toBe(400);
    const nivel2 = await preparar(6250, "resp8", 2);
    const ok = await pedir("POST", "/api/respuestas", { token: nivel2.t, cuerpo: { sesion: nivel2.s.id, setup: nivel2.f.id, decision: "venta" } });
    expect(ok.status).toBe(201);
  });

  it.each([
    ["sin sesión", { setup: "aaaaaaaaaaaa", decision: "dudo" }],
    ["con un id de setup inválido", { sesion: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", setup: "X", decision: "dudo" }],
    ["con campos de más", { sesion: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", setup: "aaaaaaaaaaaa", decision: "dudo", r: 5 }],
  ])("una petición %s da 400", async (_nombre, cuerpo) => {
    expect((await pedir("POST", "/api/respuestas", { token: await token(), cuerpo })).status).toBe(400);
  });

  it("otro usuario no puede responder en una sesión ajena", async () => {
    const { f, s } = await preparar(6300, "resp4");
    const r = await pedir("POST", "/api/respuestas", { token: await token(), cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(404);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it("si falta el fichero del resultado da 404 y no guarda nada", async () => {
    const f = fila(6400, { activo: "resp5" });
    await sembrarFilas([f]);   // en la base de datos, pero sin ficheros en R2
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["resp5"] } });
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(404);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it("más de 30 respuestas en un minuto da 429", async () => {
    const { f, sub, t, s } = await preparar(6500, "resp6");
    await rellenar(sub, 30, 20_000);
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(429);
    const espera = Number(r.headers.get("Retry-After"));
    expect(espera).toBeGreaterThanOrEqual(39);   // la más antigua tiene 20 s: faltan unos 40 para que salga de la ventana
    expect(espera).toBeLessThanOrEqual(41);
    expect((await r.json() as { codigo: string }).codigo).toBe("limite_minuto");
  });

  it("pasado el tope de respuestas del día da 429", async () => {
    const { f, sub, t, s } = await preparar(6600, "resp7");
    await rellenar(sub, MAX_POR_DIA, 2 * 60 * 60 * 1000);
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("3600");
  });

  it("en el nivel 2 el resultado dice hacia dónde iba la estrategia", async () => {
    const f = fila(6700, { activo: "resp10", direccion: "venta" });
    await sembrarCompletos([f]);
    const t = await token();
    const s = await nuevaSesion(t, { nivel: 2, filtros: { activos: ["resp10"] } });
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "compra" } });
    expect(r.status).toBe(201);
    expect((await r.json() as { direccion: string }).direccion).toBe("venta");
  });
});

// Las escrituras de D1 son la primera cuota del plan gratis que se acaba (simulación de carga del 2026-12-07), y responder
// es el 80 % de lo que escribe un jugador. Se mide la segunda respuesta: la primera de cada usuario apunta además el
// evento «primer_ejercicio».
describe("lo que escribe cada respuesta", () => {
  it("Entrenar: 4 filas (la respuesta, su clave sesión-setup y sus índices usuario-fecha y usuario-setup; eran 7): ya no queda pendiente para marcarla después", async () => {
    await sembrarCompletos([fila(880_000, { activo: "esc01" }), fila(880_001, { activo: "esc01" })]);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["esc01"] } });
    expect(s.setups).toHaveLength(2);
    expect((await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: s.setups[0], decision: "entraria" } })).status).toBe(201);
    const m = medirFilas();
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: s.setups[1], decision: "dudo" }, entorno: { DB: m.db } });
    expect(r.status).toBe(201);
    expect(m.escritas()).toBe(4);
    const guardada = await env.DB.prepare("SELECT puntua FROM respuestas WHERE sesion = ? AND setup = ?").bind(s.id, s.setups[1]).first<{ puntua: number | null }>();
    expect(guardada?.puntua).toBe(0);
  });

  it("reto de fondeo: 6 filas, las 4 de la respuesta y 2 del reto que avanza (eran 9)", async () => {
    await sembrarMes({ activo: "esc02", base: 881_000, n: 30 });
    const t = await token();
    const reto = await (await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["esc02"] } }))
      .json<{ id: string; setupActual: string }>();
    const primera = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: reto.id, setup: reto.setupActual, decision: "entraria", riesgo: 1 } });
    expect(primera.status).toBe(201);
    const { reto: estado } = await primera.json<{ reto: { setupActual: string } }>();
    const m = medirFilas();
    const r = await pedir("POST", "/api/respuestas",
      { token: t, cuerpo: { sesion: reto.id, setup: estado.setupActual, decision: "no_entraria" }, entorno: { DB: m.db } });
    expect(r.status).toBe(201);
    expect(m.escritas()).toBe(6);
  });
});
