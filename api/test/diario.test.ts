import { fechaUtc, numeroReto, sumarDias } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { prepararHasta } from "../src/diario";
import { decodificarSub, idPrueba, pedir, responder, sembrarReserva as sembrar, token } from "./ayudas";

interface Estado { fecha: string; numero: number; setups: string[]; sesion: string | null; respondidos: number; completado: boolean;
  racha: number; rachaMaxima: number }

// El almacenamiento dura todo el fichero: cada prueba empieza sin retos ni cola, y siembra la suya con ids nuevos (así lo
// que hicieron «los demás» en una prueba no se cuela en otra).
let base = 50_000;
const sembrarReserva = (activos: number, n: number) => sembrar(activos, n, (base += 1000));
beforeEach(async () => {
  await env.DB.batch(["retos_diarios_setups", "retos_diarios", "reserva_diario", "diarios_jugados"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

const hoy = () => fechaUtc(Date.now());
const ver = (t: string, fecha: string) => pedir("GET", `/api/diario?fecha=${fecha}`, { token: t });
const empezar = (t: string, fecha: string) => pedir("POST", "/api/diario", { token: t, cuerpo: { fecha } });

/** Empieza el reto de esa fecha y responde sus 5 setups (o los `cuantos` primeros) con la decisión dada. */
async function jugar(t: string, fecha: string, decision: (i: number) => string = () => "entraria", cuantos = 5) {
  const { sesion, setups } = await (await empezar(t, fecha)).json<{ sesion: string; setups: string[] }>();
  const respuestas: Response[] = [];
  for (const [i, s] of setups.slice(0, cuantos).entries()) respuestas.push(await responder(t, sesion, s, decision(i)));
  return { sesion, setups, respuestas };
}

describe("el reto diario", () => {
  it("el mismo reto para todos, sin fechas, activos ni resultados", async () => {
    await sembrarReserva(8, 20);
    const [a, b] = [await token(), await token()];
    const ra = await ver(a, hoy());
    expect(ra.status).toBe(200);
    const texto = await ra.text();
    expect(texto).not.toMatch(/momento|cierre|"compra":\{|"venta":\{|dia0\d/);
    const ea = JSON.parse(texto) as Estado;
    const eb = await (await ver(b, hoy())).json<Estado>();
    expect(ea.setups).toHaveLength(5);
    expect(eb.setups).toEqual(ea.setups);
    expect(ea).toMatchObject({ fecha: hoy(), numero: numeroReto(hoy(), env.DIARIO_INICIO), sesion: null, respondidos: 0, completado: false, racha: 0 });
    const activos = await env.DB.prepare(`SELECT COUNT(DISTINCT activo) AS n, COUNT(*) FILTER (WHERE dificultad = 'facil') AS faciles,
      COUNT(*) FILTER (WHERE dificultad = 'media') AS medios FROM setups WHERE id IN (${ea.setups.map(() => "?").join(", ")})`).bind(...ea.setups).first();
    expect(activos).toEqual({ n: 5, faciles: 1, medios: 3 });
  });

  it.each([["anteayer", -2], ["pasado mañana", 2]])("fuera de la ventana (%s) → 400 fecha_fuera", async (_n, dias) => {
    await sembrarReserva(8, 20);
    const t = await token();
    for (const r of [await ver(t, sumarDias(hoy(), dias)), await empezar(t, sumarDias(hoy(), dias))]) {
      expect(r.status).toBe(400);
      expect(await r.json()).toMatchObject({ codigo: "fecha_fuera" });
    }
    expect((await ver(t, "2026-13-40")).status).toBe(400);
  });

  it("una sesión por usuario y fecha", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    const primera = await (await empezar(t, hoy())).json<{ sesion: string; setups: string[] }>();
    const segunda = await (await empezar(t, hoy())).json<{ sesion: string; setups: string[] }>();
    expect(segunda).toEqual(primera);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesion_setups WHERE sesion = ?").bind(primera.sesion).first()).toEqual({ n: 5 });
    expect(await env.DB.prepare("SELECT tipo, nivel, tamano, filtros FROM sesiones WHERE id = ?").bind(primera.sesion).first())
      .toEqual({ tipo: "diario", nivel: 1, tamano: 5, filtros: JSON.stringify({ fecha: hoy() }) });
    expect(await (await ver(t, hoy())).json()).toMatchObject({ sesion: primera.sesion, respondidos: 0 });
  });

  it("no se puede volver atrás: tras empezar mañana, hoy da 409 fecha_pasada (Review Focus 1)", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    expect((await empezar(t, sumarDias(hoy(), 1))).status).toBe(201);
    const r = await empezar(t, hoy());
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "fecha_pasada" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ?").bind(decodificarSub(t)).first()).toEqual({ n: 1 });
  });

  it("tampoco se puede seguir respondiendo un reto anterior a otro ya empezado (409 fecha_pasada)", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    const hoyJugado = await jugar(t, hoy(), () => "entraria", 1);
    expect((await empezar(t, sumarDias(hoy(), 1))).status).toBe(201);   // mañana: sus gráficos enseñan cómo acaban los de hoy
    const r = await responder(t, hoyJugado.sesion, hoyJugado.setups[1], "entraria");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "fecha_pasada" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(hoyJugado.sesion).first()).toEqual({ n: 1 });
  });

  it("se crean en orden: pedir mañana sin hoy crea los dos, y cada activo se sirve por orden de momento (Review Focus 2)", async () => {
    await sembrarReserva(8, 20);
    expect((await ver(await token(), sumarDias(hoy(), 1))).status).toBe(200);
    const { results: retos } = await env.DB.prepare("SELECT fecha FROM retos_diarios ORDER BY fecha").all<{ fecha: string }>();
    expect(retos.map((r) => r.fecha)).toEqual([sumarDias(hoy(), -1), hoy(), sumarDias(hoy(), 1)]);   // ayer también se puede jugar
    const { results } = await env.DB.prepare(
      `SELECT rds.fecha, st.activo, st.momento FROM retos_diarios_setups rds JOIN setups st ON st.id = rds.setup ORDER BY rds.fecha`,
    ).all<{ fecha: string; activo: string; momento: string }>();
    for (const a of new Set(results.map((r) => r.activo))) {
      const momentos = results.filter((r) => r.activo === a).map((r) => r.momento);
      expect(momentos).toEqual([...momentos].sort());   // el de una fecha, anterior al de la siguiente
    }
    const colas = await env.DB.prepare(
      `SELECT activo, MAX(momento) FILTER (WHERE estado <> 'libre') AS gastado, MIN(momento) FILTER (WHERE estado = 'libre') AS libre
       FROM reserva_diario GROUP BY activo`,
    ).all<{ activo: string; gastado: string | null; libre: string }>();
    for (const c of colas.results) if (c.gastado) expect(c.gastado < c.libre).toBe(true);   // usados y quemados, siempre antes que los libres
  });

  it("creación a la vez: un solo reto y ningún setup gastado de más (Review Focus 4)", async () => {
    await sembrarReserva(8, 20);
    const creados = await Promise.all([prepararHasta(env.DB, hoy(), hoy()), prepararHasta(env.DB, hoy(), hoy())]);
    expect(creados.sort()).toEqual([0, 1]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM retos_diarios").first()).toEqual({ n: 1 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM retos_diarios_setups").first()).toEqual({ n: 5 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM reserva_diario WHERE estado = 'usado'").first()).toEqual({ n: 5 });
  });

  it("no crea fechas viejas: con el primero hace 40 días, pedir hoy crea solo ayer y hoy", async () => {
    await sembrarReserva(8, 20);
    expect(await prepararHasta(env.DB, hoy(), sumarDias(hoy(), -40))).toBe(2);
    const { results } = await env.DB.prepare("SELECT fecha, numero FROM retos_diarios ORDER BY fecha").all();
    expect(results).toEqual([{ fecha: sumarDias(hoy(), -1), numero: 40 }, { fecha: hoy(), numero: 41 }]);
  });

  it("responder no revela nada hasta el 5.º; el 5.º cierra el reto", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    const usuario = decodificarSub(t);
    const { sesion, setups, respuestas } = await jugar(t, hoy(), () => "entraria", 4);
    for (const r of respuestas) {
      expect(r.status).toBe(201);
      expect(await r.json()).toEqual({ ok: true });
    }
    const repetida = await responder(t, sesion, setups[0], "dudo");
    expect(repetida.status).toBe(409);
    expect(await repetida.json()).toEqual({ error: "Este setup ya está respondido", codigo: "respondido" });
    const version = await env.DB.prepare("SELECT progreso_version AS v FROM usuarios WHERE id = ?").bind(usuario).first<{ v: number }>();
    const quinta = await responder(t, sesion, setups[4], "no_entraria");
    expect(quinta.status).toBe(201);
    // con la 5.ª puntúan las 5 (spec del hito 8, §4.2)
    expect(await quinta.json()).toEqual({ ok: true, completado: true, puntuacion: {
      cambio: expect.any(Number), antes: expect.objectContaining({ calibrando: 0 }), despues: expect.objectContaining({ calibrando: 5 }) } });
    expect(await env.DB.prepare("SELECT estado FROM sesiones WHERE id = ?").bind(sesion).first()).toEqual({ estado: "terminada" });
    expect((await env.DB.prepare("SELECT completado FROM diarios_jugados WHERE sesion = ?").bind(sesion).first<{ completado: string }>())!.completado)
      .not.toBeNull();
    expect(await env.DB.prepare("SELECT progreso_version AS v FROM usuarios WHERE id = ?").bind(usuario).first()).toEqual({ v: version!.v + 1 });
    expect(await (await ver(t, hoy())).json()).toMatchObject({ respondidos: 5, completado: true, racha: 1, rachaMaxima: 1 });
  });

  it("el «antes» de los 5 desde el principio; el resultado, solo al completar, del lado de la estrategia y recortado", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    const { sesion, setups } = await (await empezar(t, hoy())).json<{ sesion: string; setups: string[] }>();
    for (const s of setups) expect((await pedir("GET", `/api/sesiones/${sesion}/setups/${s}/antes`, { token: t })).status).toBe(200);
    const resultado = (s: string) => pedir("GET", `/api/sesiones/${sesion}/setups/${s}/resultado`, { token: t });
    for (const [i, s] of setups.entries()) {
      expect((await resultado(s)).status).toBe(404);
      await responder(t, sesion, s, i % 2 ? "entraria" : "dudo");
    }
    const r = await resultado(setups[0]);
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ resultado: { r: number }; direccion: string; velas: { M5: number[][] } }>();
    expect(Object.keys(cuerpo).sort()).toEqual(["direccion", "id", "puntos", "resultado", "v", "velas"]);   // y sus puntos (hito 8)
    expect(cuerpo).toMatchObject({ direccion: "compra", resultado: { r: 1.2 } });
    // el siguiente setup del mismo activo en la reserva está 12 h después: el «después» de 24 h se corta ahí
    expect(Math.max(...cuerpo.velas.M5.map((v) => v[0] + 300))).toBeLessThanOrEqual(43_200);
  });

  it("el resultado del día: casillas, R, lo que hicieron los demás, racha y el texto de la tarjeta", async () => {
    await sembrarReserva(8, 20);
    const [a, b] = [await token(), await token()];
    expect((await pedir("GET", `/api/diario/${hoy()}/resultado`, { token: a })).status).toBe(404);
    const jugadaA = await jugar(a, hoy(), (i) => (i === 4 ? "dudo" : i % 2 ? "no_entraria" : "entraria"));
    await jugar(b, hoy(), () => "entraria", 3);   // b no termina, pero sus respuestas cuentan en lo de los demás
    const r = await pedir("GET", `/api/diario/${hoy()}/resultado`, { token: a });
    expect(r.status).toBe(200);
    const res = await r.json<{ setups: { setup: string; decision: string; casilla: string; r: number; entraron: number; jugadores: number }[];
      casillas: string[]; rTotal: number; racha: number; rachaMaxima: number; texto: string; numero: number; sesion: string }>();
    expect(res.setups.map((s) => s.setup)).toEqual(jugadaA.setups);
    expect(res.setups.map((s) => s.decision)).toEqual(["entraria", "no_entraria", "entraria", "no_entraria", "dudo"]);
    // la estrategia gana en todos (+1,2 R): entrar es acierto y no entrar, fallo
    expect(res.casillas).toEqual(["acierto", "fallo", "acierto", "fallo", "duda"]);
    expect(res.setups.map((s) => s.r)).toEqual([1.2, 1.2, 1.2, 1.2, 1.2]);
    expect(res.setups.map((s) => [s.entraron, s.jugadores])).toEqual([[2, 2], [1, 2], [2, 2], [0, 1], [0, 1]]);
    expect(res.rTotal).toBeCloseTo(2.4);
    expect(res).toMatchObject({ racha: 1, rachaMaxima: 1, numero: numeroReto(hoy(), env.DIARIO_INICIO), sesion: jugadaA.sesion });
    expect(res.texto).toBe(`¿Tú entrarías? · Reto #${numeroReto(hoy(), env.DIARIO_INICIO)} 🟩🟥🟩🟥⬜ +2,4 R\n${env.ORIGEN_APP}`);
  });

  it("la racha: completar ayer y hoy da 2", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    await jugar(t, sumarDias(hoy(), -1));
    await jugar(t, hoy());
    expect(await (await ver(t, hoy())).json()).toMatchObject({ racha: 2, rachaMaxima: 2 });
  });

  it("el invitado con sus 20 gastados juega el reto entero y le siguen quedando 0 (Review Focus 5)", async () => {
    await sembrarReserva(8, 20);
    const t = await token({ proveedor: "anonymous" });
    const id = decodificarSub(t);
    const entrenar = crypto.randomUUID();
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 20)").bind(entrenar, id, ahora),
      ...Array.from({ length: 20 }, (_, i) => env.DB.prepare(
        "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'dudo', 1, -1, ?)",
      ).bind(id, entrenar, idPrueba(900 + i), ahora)),
    ]);
    const { respuestas } = await jugar(t, hoy());
    expect(respuestas.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ respondidos: 20 });
    expect((await pedir("GET", `/api/diario/${hoy()}/resultado`, { token: t })).status).toBe(200);
  });

  it("responder un reto cuya fecha ya salió de la ventana → 409 fecha_fuera", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    const { sesion, setups } = await jugar(t, hoy(), () => "entraria", 2);
    const vieja = sumarDias(hoy(), -3);
    await env.DB.batch([
      env.DB.prepare("UPDATE sesiones SET filtros = ? WHERE id = ?").bind(JSON.stringify({ fecha: vieja }), sesion),
      env.DB.prepare("UPDATE diarios_jugados SET fecha = ? WHERE sesion = ?").bind(vieja, sesion),
    ]);
    const r = await responder(t, sesion, setups[2], "entraria");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "fecha_fuera" });
  });

  it("el historial: los completados, del más reciente al más antiguo, con casillas y R; «antes» pagina", async () => {
    await sembrarReserva(8, 20);
    const t = await token();
    await jugar(t, sumarDias(hoy(), -1), () => "no_entraria");
    await jugar(t, hoy());
    const filas = await (await pedir("GET", "/api/diarios", { token: t })).json<{ fecha: string; numero: number; casillas: string[]; rTotal: number }[]>();
    expect(filas.map((f) => f.fecha)).toEqual([hoy(), sumarDias(hoy(), -1)]);
    expect(filas[0]).toMatchObject({ numero: numeroReto(hoy(), env.DIARIO_INICIO), casillas: Array(5).fill("acierto") });
    expect(filas[0].rTotal).toBeCloseTo(6);
    expect(filas[1]).toMatchObject({ casillas: Array(5).fill("fallo"), rTotal: 0 });
    const pagina = await (await pedir("GET", `/api/diarios?antes=${hoy()}`, { token: t })).json<{ fecha: string }[]>();
    expect(pagina.map((f) => f.fecha)).toEqual([sumarDias(hoy(), -1)]);
  });

  it("sin reserva suficiente → 503 sin_reto", async () => {
    const r = await ver(await token(), hoy());
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ codigo: "sin_reto" });
  });
});
