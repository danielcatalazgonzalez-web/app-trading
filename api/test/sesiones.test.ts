import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { VENTANA, elegirSetups } from "../src/sesiones";
import {
  TOPE_CONSULTAS, catalogo24, contarConsultas, fila, moverGrupo, nuevaSesion, nuevoExamen, pedir, retirarCatalogo, sembrarCompletos, sembrarFilas, sembrarMes,
  token,
} from "./ayudas";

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
    const r = await pedir("POST", "/api/sesiones", { token: await token(), cuerpo });
    expect(r.status).toBe(400);
  });

  it("rechaza un cuerpo que no es JSON con 400 y uno enorme con 413", async () => {
    const t = await token();
    expect((await pedir("POST", "/api/sesiones", { token: t, cuerpoCrudo: "{no es json" })).status).toBe(400);
    expect((await pedir("POST", "/api/sesiones", { token: t, cuerpoCrudo: "x".repeat(20_000) })).status).toBe(413);
    expect((await pedir("POST", "/api/sesiones", { token: t, cuerpoCrudo: "€".repeat(4000) })).status).toBe(413);   // 12.000 bytes
  });

  it("los intentos sin setups también cuentan para el tope de sesiones", async () => {
    const t = await token();
    const imposible = { token: t, cuerpo: { ...cuerpoBase, filtros: { activos: ["nohay"] } } };
    for (let i = 0; i < 20; i++) expect((await pedir("POST", "/api/sesiones", imposible)).status).toBe(422);
    expect((await pedir("POST", "/api/sesiones", imposible)).status).toBe(429);
  });

  it("apuntar un setup en una sesión escribe una sola fila (D1 cobra por fila escrita)", async () => {
    const f = fila(40_000, { activo: "escr1" });
    await sembrarFilas([f]);
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('escritor', 1, '2020-01-01') ON CONFLICT DO NOTHING").run();
    const sesion = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, 'escritor', 'entrenamiento', 1, '{}', '2020-01-01')")
      .bind(sesion).run();
    const r = await env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(sesion, f.id).run();
    expect(r.meta.rows_written).toBe(1);
  });

  it("sin setups que cumplan los filtros da 422", async () => {
    const r = await pedir("POST", "/api/sesiones", { token: await token(), cuerpo: { ...cuerpoBase, filtros: { activos: ["nohay"] } } });
    expect(r.status).toBe(422);
  });

  it("nunca incluye setups de la reserva y devuelve los que haya si se piden más", async () => {
    await sembrarFilas([
      ...Array.from({ length: 30 }, (_, i) => fila(1000 + i, { activo: "reserva1", reserva: 1 })),
      ...Array.from({ length: 5 }, (_, i) => fila(1100 + i, { activo: "reserva1" })),
    ]);
    const r = await pedir("POST", "/api/sesiones", { token: await token(), cuerpo: { ...cuerpoBase, tamano: 20, filtros: { activos: ["reserva1"] } } });
    expect(r.status).toBe(201);
    const s = await r.json() as Sesion;
    expect(s.setups.sort()).toEqual(Array.from({ length: 5 }, (_, i) => fila(1100 + i).id).sort());
  });

  it("respeta los filtros", async () => {
    await sembrarFilas([
      ...Array.from({ length: 20 }, (_, i) => fila(2000 + i, { activo: "filtro1", dificultad: "facil" })),
      ...Array.from({ length: 20 }, (_, i) => fila(2100 + i, { activo: "filtro1", dificultad: "dificil", estilo: "swing" })),
    ]);
    const r = await pedir("POST", "/api/sesiones", { token: await token(), cuerpo: {
      ...cuerpoBase, tamano: 50, filtros: { activos: ["filtro1"], dificultades: ["dificil"], estilos: ["swing"] } } });
    const s = await r.json() as Sesion;
    expect(s.setups).toHaveLength(20);
    expect(s.setups.every((id) => Array.from({ length: 20 }, (_, i) => fila(2100 + i).id).includes(id))).toBe(true);
  });

  it("crear una de 50 no pasa del tope de consultas de D1: la lista va de 33 en 33 (auditoría del 2026-10-28, §3.6)", async () => {
    await sembrarFilas(Array.from({ length: 50 }, (_, i) => fila(910_000 + i, { activo: "tope2" })));
    const { db, consultas } = contarConsultas();
    const r = await pedir("POST", "/api/sesiones", {
      token: await token(), cuerpo: { ...cuerpoBase, tamano: 50, filtros: { activos: ["tope2"] } }, entorno: { DB: db },
    });
    expect(r.status).toBe(201);
    expect((await r.json() as Sesion).setups).toHaveLength(50);
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  });

  it("da prioridad a los setups que el usuario no ha respondido", async () => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    await pedir("GET", "/api/yo", { token: t });   // da de alta al usuario
    const filas = Array.from({ length: 100 }, (_, i) => fila(3000 + i, { activo: "vistos1" }));
    await sembrarFilas(filas);
    const vistos = filas.slice(0, 60).map((f) => f.id);
    await env.DB.batch(vistos.map((id) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, 'previa', ?, 1, 'dudo', 0, 0, '2020-01-01T00:00:00.000Z')",
    ).bind(sub, id)));
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { ...cuerpoBase, tamano: 20, filtros: { activos: ["vistos1"] } } });
    const s = await r.json() as Sesion;
    expect(s.setups).toHaveLength(20);
    expect(s.setups.some((id) => vistos.includes(id))).toBe(false);
  });

  it("guarda la sesión, su nivel y el orden de los setups", async () => {
    await sembrarFilas(Array.from({ length: 5 }, (_, i) => fila(4000 + i, { activo: "guarda1" })));
    const r = await pedir("POST", "/api/sesiones", { token: await token(), cuerpo: { tipo: "entrenamiento", nivel: 2, filtros: { activos: ["guarda1"] } } });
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
    await pedir("GET", "/api/yo", { token: t });   // da de alta al usuario
    const creada = new Date(Date.now() - haceMs).toISOString();
    await env.DB.batch(Array.from({ length: cuantas }, () => env.DB.prepare(
      "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'entrenamiento', 1, '{}', ?)",
    ).bind(crypto.randomUUID(), sub, creada)));
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: cuerpoBase });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("3600");
    expect(await r.json()).toEqual({ error: mensaje, codigo: "limite_sesiones" });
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

  it("con 24 activos, un activo y una estrategia dan la sesión completa sin leer más filas", async () => {
    const filas = catalogo24(50_000);
    await sembrarFilas(filas);
    const { ids, filasLeidas } = await elegirSetups(env.DB, "lector3", { activos: ["act03"], estrategias: ["rebote_rsi"] }, 20, 123_456_789);
    expect(ids).toHaveLength(20);
    const porId = new Map(filas.map((f) => [f.id, f]));
    expect(ids.every((id) => porId.get(id)?.activo === "act03" && porId.get(id)?.estrategia === "rebote_rsi")).toBe(true);
    expect(filasLeidas).toBeLessThanOrEqual(2 * VENTANA + 100);
  });

  it("con varios activos elegidos los reparte y no repite", async () => {
    await sembrarFilas(catalogo24(62_000));
    // un activo repetido en los filtros no puede dar setups repetidos
    const { ids } = await elegirSetups(env.DB, "lector5", { activos: ["act01", "act02", "act01"] }, 40, 55_555_555);
    expect(new Set(ids).size).toBe(40);
    const { results } = await env.DB.prepare(`SELECT DISTINCT activo FROM setups WHERE id IN (${ids.map(() => "?").join(", ")})`)
      .bind(...ids).all<{ activo: string }>();
    expect(new Set(results.map((r) => r.activo))).toEqual(new Set(["act01", "act02"]));
  });

  it("con filtros que casi nada cumple tampoco recorre todo el catálogo", async () => {
    const raros = Array.from({ length: 10 }, (_, i) => fila(30_000 + i, { activo: "raro1" }));
    await sembrarFilas([...Array.from({ length: 3000 }, (_, i) => fila(20_000 + i, { activo: "comun1" })), ...raros]);
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('lector2', 1, '2020-01-01') ON CONFLICT DO NOTHING").run();
    for (const filtros of [{ activos: ["raro1"] }, { activos: ["noexiste"] }]) {
      const { ids, filasLeidas } = await elegirSetups(env.DB, "lector2", filtros, 20, 123_456_789);
      expect(ids.every((id) => raros.some((f) => f.id === id))).toBe(true);
      expect(filasLeidas).toBeLessThanOrEqual(2 * VENTANA + 100);
    }
  });
});

describe("Entrenar y los setups de un examen o un reto abiertos", () => {
  it("Entrenar no saca setups de un reto ni de un examen abiertos", async () => {
    await retirarCatalogo();   // así el examen solo saca de «fon11»
    await sembrarMes({ activo: "fon10", base: 720_000, n: 40 });   // 20 días: el reto se los queda todos
    const t = await token();
    expect((await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["fon10"] } })).status).toBe(201);
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 10, filtros: { activos: ["fon10"] } } });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ codigo: "sin_setups" });

    await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(721_000 + i, { activo: "fon11", dificultad: "dificil" })));
    await moverGrupo(0, 1);
    const examen = await nuevoExamen(t);
    await moverGrupo(1, 0);
    const s = await nuevaSesion(t, { tamano: 50, filtros: { activos: ["fon11"] } });
    expect(s.setups).toHaveLength(10);
    expect(s.setups.filter((x) => examen.setups.includes(x))).toEqual([]);
  });
});
