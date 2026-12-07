import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { elegirExamen, elegirNoVistos } from "../src/examenes";
import {
  TOPE_CONSULTAS, catalogo24, contarConsultas, contarLecturasR2, decodificarSub, filaCompeticion, moverGrupo, nuevaSesion, nuevoExamen, pedir,
  ponerSpreadAlto, responder, retirarCatalogo, sembrarCompletos, sembrarFilas, sembrarMes, token,
} from "./ayudas";

const DIA_MS = 86_400_000;

/** `n` setups de esa dificultad desde `base`. */
const deDificultad = (dificultad: string, base: number, n: number, activo = "xauusd") =>
  Array.from({ length: n }, (_, i) => filaCompeticion(base + i, { activo, dificultad }));
const dificiles = (base: number, n: number, activo?: string) => deDificultad("dificil", base, n, activo);
const medios = (base: number, n: number, activo?: string) => deDificultad("media", base, n, activo);

/** Respuestas del usuario a esos setups en `instante`, en una sesión de Entrenar ya terminada. */
async function vistos(usuario: string, setups: { id: string }[], instante: number): Promise<void> {
  const sesion = crypto.randomUUID();
  const cuando = new Date(instante).toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'entrenamiento', 2, '{}', ?, ?, 'terminada')")
      .bind(sesion, usuario, cuando, setups.length),
    ...setups.map((f) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 2, 'compra', 1.17, -1.03, ?)",
    ).bind(usuario, sesion, f.id, cuando)),
  ]);
}

const crear = (t: string, cuerpo: unknown = { tipo: "examen" }) => pedir("POST", "/api/sesiones", { token: t, cuerpo });

describe("examen", () => {
  // El almacenamiento dura todo el fichero: cada prueba empieza con el catálogo vacío y siembra el suyo.
  beforeEach(retirarCatalogo);

  it("sale con 30 setups difíciles de nivel 2, de los activos que haya, y sin medios si hay difíciles (spec del 2026-10-29, §4.3)", async () => {
    await sembrarFilas([...dificiles(950_000, 20, "igu01"), ...dificiles(950_100, 20, "igu02"), ...dificiles(950_200, 20, "igu03"),
                        ...medios(950_300, 20, "igu04"), ...deDificultad("facil", 950_400, 20, "igu05")]);
    const t = await token();
    const e = await nuevoExamen(t);
    expect(e.setups).toHaveLength(30);
    expect(new Set(e.setups).size).toBe(30);
    const { results } = await env.DB.prepare(`SELECT activo, dificultad FROM setups WHERE id IN (${e.setups.map(() => "?").join(", ")})`)
      .bind(...e.setups).all<{ activo: string; dificultad: string }>();
    expect(results.map((f) => f.dificultad)).toEqual(Array(30).fill("dificil"));
    expect(new Set(results.map((f) => f.activo)).size).toBeGreaterThan(1);   // como mucho 20 de cada uno
    expect(await (await pedir("GET", "/api/sesiones/actual", { token: t })).json()).toMatchObject({ id: e.id, nivel: 2, tamano: 30, setups: e.setups });
  });

  it.each([
    ["el nivel", { nivel: 1 }],
    ["el tamaño", { tamano: 100 }],
    ["filtros", { filtros: {} }],
    ["el nivel, el tamaño y los fáciles, como antes", { nivel: 2, tamano: 30, filtros: { dificultades: ["facil"] } }],
  ])("pedir %s da 400: en el examen no se elige nada", async (_nombre, extra) => {
    await sembrarFilas(deDificultad("facil", 951_000, 30));
    const t = await token();
    const r = await crear(t, { tipo: "examen", ...extra });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ codigo: "peticion" });
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);
  });

  it("crearlo no pasa del tope de consultas de D1, tampoco cuando se acaban los difíciles (auditoría del 2026-10-28, §3.6)", async () => {
    await sembrarFilas([...dificiles(900_000, 10), ...medios(900_100, 25)]);
    const t = await token();
    const { db, consultas } = contarConsultas();
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen" }, entorno: { DB: db } });
    expect(r.status).toBe(201);
    const { id, setups } = await r.json<{ id: string; setups: string[] }>();
    expect(setups).toHaveLength(30);
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
    expect(await (await pedir("GET", "/api/sesiones/actual", { token: t })).json()).toMatchObject({ id, setups });   // en su orden
  });

  it("con los difíciles agotados y casi todos los medios vistos, crearlo tampoco pasa del tope de consultas (pendiente del hito 9)", async () => {
    await sembrarFilas(catalogo24(60_000));
    await moverGrupo(0, 1);
    // un tercio difíciles y un tercio medios, repartidos por todo el índice
    await env.DB.prepare("UPDATE setups SET dificultad = CASE azar % 3 WHEN 0 THEN 'dificil' WHEN 1 THEN 'media' ELSE 'facil' END").run();
    const t = await token();
    const usuario = decodificarSub(t);
    const sesion = crypto.randomUUID();
    const cuando = new Date().toISOString();
    await env.DB.batch([   // vistos todos los difíciles y todos los medios menos 10
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'entrenamiento', 2, '{}', ?, 1, 'terminada')")
        .bind(sesion, usuario, cuando),
      env.DB.prepare(
        `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada, puntua)
         SELECT ?, ?, id, 2, 'compra', 1, -1, ?, 0 FROM setups
         WHERE dificultad = 'dificil' OR (dificultad = 'media' AND id NOT IN (SELECT id FROM setups WHERE dificultad = 'media' ORDER BY id LIMIT 10))`,
      ).bind(usuario, sesion, cuando),
    ]);
    const { db, consultas } = contarConsultas();
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen" }, entorno: { DB: db } });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ codigo: "sin_setups" });
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  });

  it("dos peticiones a la vez no abren dos exámenes: una da 409 (auditoría del 2026-10-28, §3.5)", async () => {
    await sembrarFilas(dificiles(920_000, 60));
    const t = await token();
    const usuario = decodificarSub(t);
    const [a, b] = await Promise.all([crear(t), crear(t)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await (a.status === 409 ? a : b).json()).toMatchObject({ codigo: "examen_abierto" });
    const abiertos = "SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND tipo = 'examen' AND estado = 'en_curso'";
    expect(await env.DB.prepare(abiertos).bind(usuario).first()).toEqual({ n: 1 });
    // y aunque alguien se saltara la comprobación, la base de datos no admite un segundo examen abierto
    await expect(env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', 2, '{}', ?, 30)")
      .bind(crypto.randomUUID(), usuario, new Date().toISOString()).run()).rejects.toThrow(/UNIQUE constraint failed: sesiones\.usuario/);
  });

  it("crea un examen solo con setups no vistos y responde sin resultado", async () => {
    await sembrarCompletos(dificiles(1, 80));
    const t = await token();
    await moverGrupo(1, 0);
    const previa = await nuevaSesion(t, { tamano: 5, filtros: { dificultades: ["dificil"] } });
    for (const s of previa.setups) await responder(t, previa.id, s, "dudo");
    await moverGrupo(0, 1);
    const e = await nuevoExamen(t);
    expect(e.setups).toHaveLength(30);
    expect(e.setups.some((s) => previa.setups.includes(s))).toBe(false);
    const r = await responder(t, e.id, e.setups[0], "compra");
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ ok: true });
    const repetida = await responder(t, e.id, e.setups[0], "compra");
    expect(repetida.status).toBe(409);
    expect(JSON.stringify(await repetida.json())).not.toMatch(/"(compra|venta)":\{|"toca"|despues/);
    const antes = await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[1]}/antes`, { token: t });
    expect(JSON.stringify(await antes.json())).not.toMatch(/"(compra|venta)":\{|"toca"/);
  });

  it("si no llega a 30 ni con los medios sin ver: 422 con disponibles y ningún examen abierto (Review Focus 2)", async () => {
    // los ya vistos no vuelven, ni los de hace 200 días (sin repetidos: decidido el 2026-10-31)
    const yaVistos = [...dificiles(200, 5), ...dificiles(210, 10), ...medios(220, 10)];
    await sembrarFilas([...dificiles(230, 10), ...medios(240, 5), ...yaVistos]);
    const t = await token();
    const usuario = decodificarSub(t);
    await vistos(usuario, [...yaVistos.slice(0, 5), ...yaVistos.slice(15)], Date.now() - 200 * DIA_MS);
    await vistos(usuario, yaVistos.slice(5, 15), Date.now() - 100 * DIA_MS);
    const r = await crear(t);
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ codigo: "sin_setups", disponibles: 15 });
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);
  });

  it("los intentos sin setups suficientes cuentan para el tope: el 21.º en una hora da 429", async () => {
    await sembrarFilas(dificiles(250, 10));
    const t = await token();
    for (let i = 0; i < 20; i++) expect((await crear(t)).status).toBe(422);
    const r = await crear(t);
    expect(r.status).toBe(429);
    expect(await r.json()).toMatchObject({ codigo: "limite_sesiones" });
    // Ni examen abierto ni exámenes fantasma en el historial.
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);
    expect(await (await pedir("GET", "/api/examenes", { token: t })).json()).toEqual([]);
  });

  it("un solo examen abierto; al responder el último se cierra solo; terminar es idempotente", async () => {
    await sembrarCompletos(dificiles(300, 80));
    const t = await token();
    const e = await nuevoExamen(t);
    const actual = await (await pedir("GET", "/api/sesiones/actual", { token: t })).json();
    expect(actual).toMatchObject({ id: e.id, nivel: 2, tamano: 30, setups: e.setups, respondidos: [] });
    const otro = await crear(t);
    expect(otro.status).toBe(409);
    expect(await otro.json()).toMatchObject({ codigo: "examen_abierto" });
    for (const s of e.setups) expect((await responder(t, e.id, s, "compra")).status).toBe(201);
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);   // se cerró solo
    const r1 = await (await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).json();
    const r2 = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
    expect(r1).toMatchObject({ id: e.id, respondidas: 30, completa: true, posicion: { percentil: null, comparables: 0 } });
    expect(r2.veredicto).toEqual(r1.veredicto);
    expect(r1.setups).toHaveLength(30);
  });

  it("«Terminar ahora» con 5 respuestas: incompleto y datos insuficientes; responder después → examen_cerrado", async () => {
    await sembrarCompletos(dificiles(400, 80));
    const t = await token();
    const e = await nuevoExamen(t);
    for (const s of e.setups.slice(0, 5)) await responder(t, e.id, s, "no_operar");
    const rev = await (await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).json();
    expect(rev).toMatchObject({ respondidas: 5, completa: false, veredicto: { estado: "datos_insuficientes" } });
    const r = await responder(t, e.id, e.setups[6], "no_operar");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "examen_cerrado" });
    expect((await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).status).toBe(200);
  });

  it("la revisión de un examen abierto o ajeno no existe (404)", async () => {
    await sembrarFilas(dificiles(600, 40));
    const t = await token();
    const e = await nuevoExamen(t);
    expect((await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).status).toBe(404);
    expect((await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: await token() })).status).toBe(404);
  });

  it("no lleva setups con el spread por encima de medio stop (informe del 2026-12-07, punto 1b): un difícil alto se sustituye por otro difícil", async () => {
    const difs = dificiles(970_000, 35);
    await sembrarCompletos([...difs, ...medios(970_100, 30)]);
    await ponerSpreadAlto(difs.slice(0, 5));
    const lecturas = contarLecturasR2();
    const r = await pedir("POST", "/api/sesiones", { token: await token(), cuerpo: { tipo: "examen" }, entorno: { SETUPS: lecturas.bucket } });
    expect(r.status).toBe(201);
    const { setups } = await r.json<{ setups: string[] }>();
    expect([...setups].sort()).toEqual(difs.slice(5).map((f) => f.id).sort());   // los 30 difíciles buenos, ningún medio
    expect(lecturas.claves.length).toBeLessThanOrEqual(2 * 30);
  });

  it("los medios que completan el examen tampoco llevan el spread por encima de medio stop", async () => {
    const difs = dificiles(971_000, 29);
    const meds = medios(971_100, 6);
    await sembrarCompletos([...difs, ...meds]);
    await ponerSpreadAlto([...difs.slice(0, 2), ...meds.slice(0, 2)]);
    const { setups } = await nuevoExamen(await token());
    expect(new Set(setups).size).toBe(30);
    const de = (filas: { id: string }[]) => setups.filter((s) => filas.some((f) => f.id === s));
    expect(de(difs.slice(2))).toHaveLength(27);   // los difíciles buenos, todos
    expect(de(meds.slice(2))).toHaveLength(3);    // y 3 de los 4 medios buenos
  });

  it("no saca setups de un reto abierto", async () => {
    await sembrarMes({ activo: "fon12", base: 730_000, n: 40, dificultad: "dificil" });   // con tiempos: el reto se los queda todos
    const otros = dificiles(731_000, 30, "fon12");   // sin tiempos
    await sembrarFilas(otros);
    const t = await token();
    const reto = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["fon12"] } });
    expect(reto.status).toBe(201);
    const { id } = await reto.json<{ id: string }>();
    const lista = new Set((await env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ?").bind(id).all<{ setup: string }>())
      .results.map((f) => f.setup));
    expect(lista.size).toBe(40);
    await moverGrupo(0, 1);
    const e = await nuevoExamen(t);
    expect([...e.setups].sort()).toEqual(otros.map((f) => f.id).sort());
  });
});

describe("elegirExamen (spec del 2026-10-29, §4.3; sin repetidos desde el 2026-10-31)", () => {
  beforeEach(retirarCatalogo);

  it("con 20 difíciles sin ver y 15 medios sin ver: los 20 difíciles y 10 medios, y nunca uno ya visto, aunque sea de hace 200 días", async () => {
    const ahora = Date.now();
    const sinVer = dificiles(960_000, 20);
    const mediosSinVer = medios(960_100, 15);
    const deHace200 = [...dificiles(960_200, 10), ...medios(960_400, 5)];
    const recientes = dificiles(960_300, 10);
    await sembrarFilas([...sinVer, ...mediosSinVer, ...deHace200, ...recientes]);
    const usuario = decodificarSub(await token());
    await vistos(usuario, deHace200, ahora - 200 * DIA_MS);
    await vistos(usuario, recientes, ahora - 100 * DIA_MS);

    const ids = await elegirExamen(env.DB, usuario, 123_456_789);
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
    const de = (filas: { id: string }[]) => ids.filter((id) => filas.some((f) => f.id === id));
    expect(de(sinVer)).toHaveLength(20);   // primero, todos los difíciles sin ver
    expect(de(mediosSinVer)).toHaveLength(10);
    expect(de([...deHace200, ...recientes])).toEqual([]);
  });
});

describe("elegirNoVistos", () => {
  it("con dos activos elegidos, el examen mezcla los dos (no se llena con el primero)", async () => {
    await sembrarFilas(catalogo24(80_000));
    const ids = await elegirNoVistos(env.DB, "lector6", { activos: ["act01", "act02"] }, 60, 222_333_444);
    expect(ids).toHaveLength(60);
    const { results } = await env.DB.prepare(
      `SELECT activo, COUNT(*) AS n FROM setups WHERE id IN (${ids.map(() => "?").join(", ")}) GROUP BY activo`,
    ).bind(...ids).all<{ activo: string; n: number }>();
    const porActivo = Object.fromEntries(results.map((r) => [r.activo, r.n]));
    expect(porActivo.act01).toBeGreaterThanOrEqual(15);
    expect(porActivo.act02).toBeGreaterThanOrEqual(15);
  });

  it("con 24 activos, un examen de 60 de un activo y una estrategia encuentra 60 no vistos", async () => {
    await sembrarFilas(catalogo24(70_000));
    const ids = await elegirNoVistos(env.DB, "lector4", { activos: ["act05"], estrategias: ["bollinger"] }, 60, 987_654_321);
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
  });

  it("los setups de lo abierto se piden una vez, no en cada trozo de candidatos (límite de consultas de D1)", async () => {
    await sembrarFilas(catalogo24(100_000));
    const consultas: string[] = [];
    const db = new Proxy(env.DB, {
      get(o, k) {
        if (k === "prepare") return (sql: string) => (consultas.push(sql), o.prepare(sql));
        const v = Reflect.get(o, k, o);
        return typeof v === "function" ? v.bind(o) : v;
      },
    });
    const ids = await elegirNoVistos(db, "lector7", { activos: ["act07"] }, 200, 123_456_789);
    expect(ids).toHaveLength(200);
    expect(consultas.filter((q) => q.includes("setup IN"))).toEqual([]);   // lo visto viene con la ventana del índice
    // un solo lote con las dos: lo abierto (examen, reto y duelo) y lo de Entrenar sin contestar (auditoría del 2026-11-04)
    expect(consultas.filter((q) => q.includes("sesion_setups"))).toHaveLength(2);
  });
});
