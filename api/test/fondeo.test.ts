import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { decodificarSub, fila, moverGrupo, nuevaSesion, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos, sembrarMes, token } from "./ayudas";

const crear = (t: string, cuerpo: unknown) => pedir("POST", "/api/fondeo", { token: t, cuerpo });
const FECHAS = /momento|cierre|"20\d\d-/;
const DIA_MS = 86_400_000;

it("crea un reto: 201 con el estado inicial y ninguna fecha ni cierre", async () => {
  const filas = await sembrarMes({ activo: "fon01", base: 700_000, n: 30 });   // 2 al día durante 15 días
  const t = await token();
  const r = await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon01"] });
  expect(r.status).toBe(201);
  const texto = await r.text();
  expect(texto).not.toMatch(FECHAS);
  expect(JSON.parse(texto)).toMatchObject({ capital: 1_000_000, saldo: 1_000_000, saldoInicioDia: 1_000_000, estilo: "intradia",
    activos: ["fon01"], respondidos: 0, total: 30, dia: 1, dias: 15, hoy: 1, hoyTotal: 2, setupActual: filas[0].id });
  const actual = await pedir("GET", "/api/fondeo/actual", { token: t });
  expect(await actual.json()).toEqual(JSON.parse(texto));
});

it("solo registrados: 403 al crear y al pedir el actual", async () => {
  const t = await token({ proveedor: "anonymous" });
  expect(await (await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon01"] })).json()).toMatchObject({ codigo: "solo_registrados" });
  expect((await pedir("GET", "/api/fondeo/actual", { token: t })).status).toBe(403);
});

it("400 con un capital, un estilo o unos activos que no valen", async () => {
  const t = await token();
  for (const cuerpo of [
    { capital: 12_345, estilo: "intradia", activos: ["fon01"] },
    { capital: 10_000, estilo: "scalping", activos: ["fon01"] },
    { capital: 10_000, estilo: "intradia", activos: [] },
    { capital: 10_000, estilo: "intradia", activos: ["aaa", "bbb", "ccc", "ddd"] },
  ]) expect((await crear(t, cuerpo)).status).toBe(400);
});

it("un reto abierto a la vez: 409 reto_abierto", async () => {
  await sembrarMes({ activo: "fon02", base: 701_000, n: 30 });
  const t = await token();
  expect((await crear(t, { capital: 25_000, estilo: "intradia", activos: ["fon02"] })).status).toBe(201);
  const r = await crear(t, { capital: 25_000, estilo: "intradia", activos: ["fon02"] });
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "reto_abierto" });
});

it("dos creaciones a la vez (un reintento que se adelanta): una 201, otra 409 reto_abierto y un solo reto abierto", async () => {
  await sembrarMes({ activo: "fon08", base: 707_000, n: 30 });
  const t = await token();
  const cuerpo = { capital: 10_000, estilo: "intradia", activos: ["fon08"] };
  const respuestas = await Promise.all([crear(t, cuerpo), crear(t, cuerpo)]);
  expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await respuestas.find((r) => r.status === 409)!.json()).toMatchObject({ codigo: "reto_abierto" });
  const abiertos = await env.DB.prepare("SELECT COUNT(*) AS n FROM retos_fondeo WHERE usuario = ? AND motivo IS NULL").bind(decodificarSub(t)).first();
  expect(abiertos).toEqual({ n: 1 });
  // la creación que pierde no deja nada a medias: ni su sesión ni su lista
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND tipo = 'fondeo'").bind(decodificarSub(t)).first()).toEqual({ n: 1 });
});

it("sin un mes con 20 setups: 422 sin_meses y el intento cuenta para el tope", async () => {
  await sembrarMes({ activo: "fon03", base: 702_000, n: 15 });
  const t = await token();
  const r = await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon03"] });
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({ codigo: "sin_meses", error: "No quedan meses con setups sin ver para esos activos; prueba con otros" });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ?").bind(decodificarSub(t)).first()).toEqual({ n: 1 });
});

it("los setups sin tiempos no entran: 422 sin_meses", async () => {
  await sembrarCompletos(Array.from({ length: 30 }, (_, i) => fila(703_000 + i, { activo: "fon04" })));
  const t = await token();
  expect((await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon04"] })).status).toBe(422);
});

it("no entran los ya vistos ni los del examen abierto", async () => {
  await retirarCatalogo();   // así solo pueden salir estos
  await sembrarMes({ activo: "fon05", base: 704_000, n: 70, cadaMin: 600, dificultad: "dificil" });   // 29 días: una sola ventana
  const t = await token();
  const s = await nuevaSesion(t, { tamano: 10, filtros: { activos: ["fon05"] } });
  for (const id of s.setups) await responder(t, s.id, id, "dudo");
  await moverGrupo(0, 1);
  const examen = await nuevoExamen(t);
  await moverGrupo(1, 0);
  const r = await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon05"] });
  expect(r.status).toBe(201);
  const { id, total } = await r.json<{ id: string; total: number }>();
  expect(total).toBe(30);
  const lista = (await env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ?").bind(id).all<{ setup: string }>())
    .results.map((f) => f.setup);
  const fuera = new Set([...s.setups, ...examen.setups]);
  expect(lista.filter((x) => fuera.has(x))).toEqual([]);
});

it("el tope de sesiones vale también para el reto: 429 limite_sesiones", async () => {
  await sembrarMes({ activo: "fon06", base: 705_000, n: 30 });
  const t = await token();
  const sub = decodificarSub(t);
  await env.DB.batch(Array.from({ length: 20 }, () => env.DB.prepare(
    "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'entrenamiento', 1, '{}', ?)",
  ).bind(crypto.randomUUID(), sub, new Date().toISOString())));
  const r = await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon06"] });
  expect(r.status).toBe(429);
  expect(await r.json()).toMatchObject({ codigo: "limite_sesiones" });
});

it("30 días sin jugar: al pedir el actual se cierra como abandonado", async () => {
  await sembrarMes({ activo: "fon07", base: 706_000, n: 30 });
  const t = await token();
  const { id } = await (await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon07"] })).json<{ id: string }>();
  const ultima = new Date(Date.now() - 31 * DIA_MS).toISOString();
  await env.DB.prepare("UPDATE retos_fondeo SET ultima = ? WHERE sesion = ?").bind(ultima, id).run();
  expect((await pedir("GET", "/api/fondeo/actual", { token: t })).status).toBe(204);
  expect(await env.DB.prepare("SELECT motivo, terminada, pct FROM retos_fondeo WHERE sesion = ?").bind(id).first())
    .toEqual({ motivo: "abandonado", terminada: new Date(Date.parse(ultima) + 30 * DIA_MS).toISOString(), pct: 0 });
  expect(await env.DB.prepare("SELECT estado FROM sesiones WHERE id = ?").bind(id).first()).toEqual({ estado: "terminada" });
  expect((await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon07"] })).status).toBe(201);
});
