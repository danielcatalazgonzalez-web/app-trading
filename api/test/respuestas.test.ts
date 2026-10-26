import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { despuesDe, fila, nuevaSesion, pedir, sembrarCompletos, sembrarFilas, token } from "./ayudas";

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
    // un registrado: la primera respuesta puntúa (spec del hito 8, §4.2)
    expect(await r.json()).toEqual({ ...despuesDe(f), direccion: "compra", puntuacion: {
      cambio: expect.any(Number), antes: expect.objectContaining({ puntuacion: 1500, calibrando: 0 }),
      despues: expect.objectContaining({ calibrando: 1 }) } });
    const guardada = await env.DB.prepare("SELECT decision, nivel, r_compra, r_venta FROM respuestas WHERE sesion = ? AND setup = ?")
      .bind(s.id, f.id).first();
    expect(guardada).toEqual({ decision: "entraria", nivel: 1, r_compra: 1.17, r_venta: -1.03 });
  });

  it("no se puede responder dos veces el mismo setup", async () => {
    const { f, t, s } = await preparar(6100, "resp2");
    const cuerpo = { sesion: s.id, setup: f.id, decision: "no_entraria" };
    const primera = await pedir("POST", "/api/respuestas", { token: t, cuerpo });
    expect(primera.status).toBe(201);
    const { puntuacion } = await primera.json<{ puntuacion: { cambio: number } }>();
    const otra = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { ...cuerpo, decision: "entraria" } });
    expect(otra.status).toBe(409);
    // la app puede haber perdido el 201: el reintento recibe la decisión guardada, el resultado y los puntos guardados
    expect(await otra.json()).toEqual({ error: "Este setup ya está respondido", codigo: "respondido", decision: "no_entraria",
                                        despues: { ...despuesDe(f), direccion: "compra" }, puntos: puntuacion.cambio });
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

  it("más de 500 respuestas en un día da 429", async () => {
    const { f, sub, t, s } = await preparar(6600, "resp7");
    await rellenar(sub, 500, 2 * 60 * 60 * 1000);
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
