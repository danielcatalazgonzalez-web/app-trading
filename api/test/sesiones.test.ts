import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { elegirSetups } from "../src/sesiones";
import { fila, pedir, sembrarFilas, token } from "./ayudas";

type Sesion = { id: string; setups: string[] };
const cuerpoBase = { tipo: "entrenamiento", nivel: 1 };

describe("POST /sesiones", () => {
  it.each([
    ["un tipo desconocido", { ...cuerpoBase, tipo: "examen" }],
    ["un nivel 3", { ...cuerpoBase, nivel: 3 }],
    ["tamaño 0", { ...cuerpoBase, tamano: 0 }],
    ["tamaño 51", { ...cuerpoBase, tamano: 51 }],
    ["un filtro inventado", { ...cuerpoBase, filtros: { colores: ["rojo"] } }],
    ["un campo de más", { ...cuerpoBase, trampa: true }],
  ])("rechaza %s con 400", async (_nombre, cuerpo) => {
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo });
    expect(r.status).toBe(400);
  });

  it("rechaza un cuerpo que no es JSON con 400 y uno enorme con 413", async () => {
    const t = await token();
    expect((await pedir("POST", "/sesiones", { token: t, cuerpoCrudo: "{no es json" })).status).toBe(400);
    expect((await pedir("POST", "/sesiones", { token: t, cuerpoCrudo: "x".repeat(20_000) })).status).toBe(413);
  });

  it("sin setups que cumplan los filtros da 422", async () => {
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: { ...cuerpoBase, filtros: { activos: ["nohay"] } } });
    expect(r.status).toBe(422);
  });

  it("nunca incluye setups de la reserva y devuelve los que haya si se piden más", async () => {
    await sembrarFilas([
      ...Array.from({ length: 30 }, (_, i) => fila(1000 + i, { activo: "reserva1", reserva: 1 })),
      ...Array.from({ length: 5 }, (_, i) => fila(1100 + i, { activo: "reserva1" })),
    ]);
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: { ...cuerpoBase, tamano: 20, filtros: { activos: ["reserva1"] } } });
    expect(r.status).toBe(201);
    const s = await r.json() as Sesion;
    expect(s.setups.sort()).toEqual(Array.from({ length: 5 }, (_, i) => fila(1100 + i).id).sort());
  });

  it("respeta los filtros", async () => {
    await sembrarFilas([
      ...Array.from({ length: 20 }, (_, i) => fila(2000 + i, { activo: "filtro1", dificultad: "facil" })),
      ...Array.from({ length: 20 }, (_, i) => fila(2100 + i, { activo: "filtro1", dificultad: "dificil", estilo: "swing" })),
    ]);
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: {
      ...cuerpoBase, tamano: 50, filtros: { activos: ["filtro1"], dificultades: ["dificil"], estilos: ["swing"] } } });
    const s = await r.json() as Sesion;
    expect(s.setups).toHaveLength(20);
    expect(s.setups.every((id) => Array.from({ length: 20 }, (_, i) => fila(2100 + i).id).includes(id))).toBe(true);
  });

  it("da prioridad a los setups que el usuario no ha respondido", async () => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    await pedir("GET", "/yo", { token: t });   // da de alta al usuario
    const filas = Array.from({ length: 100 }, (_, i) => fila(3000 + i, { activo: "vistos1" }));
    await sembrarFilas(filas);
    const vistos = filas.slice(0, 60).map((f) => f.id);
    await env.DB.batch(vistos.map((id) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, 'previa', ?, 1, 'dudo', 0, 0, '2020-01-01T00:00:00.000Z')",
    ).bind(sub, id)));
    const r = await pedir("POST", "/sesiones", { token: t, cuerpo: { ...cuerpoBase, tamano: 20, filtros: { activos: ["vistos1"] } } });
    const s = await r.json() as Sesion;
    expect(s.setups).toHaveLength(20);
    expect(s.setups.some((id) => vistos.includes(id))).toBe(false);
  });

  it("guarda la sesión, su nivel y el orden de los setups", async () => {
    await sembrarFilas(Array.from({ length: 5 }, (_, i) => fila(4000 + i, { activo: "guarda1" })));
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: { tipo: "entrenamiento", nivel: 2, filtros: { activos: ["guarda1"] } } });
    const s = await r.json() as Sesion;
    const sesion = await env.DB.prepare("SELECT nivel, tipo FROM sesiones WHERE id = ?").bind(s.id).first();
    expect(sesion).toEqual({ nivel: 2, tipo: "entrenamiento" });
    const { results } = await env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ? ORDER BY orden").bind(s.id).all<{ setup: string }>();
    expect(results.map((x) => x.setup)).toEqual(s.setups);
  });

  it.each([
    ["20 sesiones en la última hora", 20, 10 * 60 * 1000, "Has creado muchas sesiones seguidas; espera un rato"],
    ["100 sesiones en el último día", 100, 2 * 60 * 60 * 1000, "Has llegado al límite de 100 sesiones al día"],
  ])("con %s da 429", async (_nombre, cuantas, haceMs, mensaje) => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    await pedir("GET", "/yo", { token: t });   // da de alta al usuario
    const creada = new Date(Date.now() - haceMs).toISOString();
    await env.DB.batch(Array.from({ length: cuantas }, () => env.DB.prepare(
      "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'entrenamiento', 1, '{}', ?)",
    ).bind(crypto.randomUUID(), sub, creada)));
    const r = await pedir("POST", "/sesiones", { token: t, cuerpo: cuerpoBase });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("3600");
    expect(await r.json()).toEqual({ error: mensaje });
  });
});

describe("elegirSetups", () => {
  it("no recorre todo el catálogo para elegir", async () => {
    await sembrarFilas(Array.from({ length: 3000 }, (_, i) => fila(10_000 + i, { activo: "grande1" })));
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('lector', 1, '2020-01-01') ON CONFLICT DO NOTHING").run();
    const { ids, filasLeidas } = await elegirSetups(env.DB, "lector", { activos: ["grande1"] }, 20, 123_456_789);
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(filasLeidas).toBeGreaterThan(0);   // D1 informa de verdad de las filas leídas
    expect(filasLeidas).toBeLessThan(1000);
  });
});
