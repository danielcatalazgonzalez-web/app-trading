import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { filaDeReto } from "../src/fondeo";
import type { MotivoFinal } from "@app/nucleo";
import { anotarJugadaTorneo, cerrarTemporada, estadoTrasFinal, filaTorneo, finTemporada, temporadaActual } from "../src/torneo";
import { pedir, sembrarMes, token, vaciarTablasRangos } from "./ayudas";
import { RESERVA_COMPETICION as reserva } from "../src/catalogo";

type InfoTorneo = { temporada: string; cierra: string; dias: number; diasMinimos: number; setups: number; setupsMinimos: number; pct: number;
  caida: number; puntos: number; puesto: number | null; total: number; motivo: string | null };
type Reto = { id: string; capital: number; saldo: number; respondidos: number; total: number; setupActual: string | null; modo: string;
  estilo: string; activos: string[]; torneo?: InfoTorneo };
type Cuerpo = { reto: Reto; final?: { motivo: string; pct: number }; codigo?: string };

let base = 780_000;
// el competitivo saca los difíciles de todo el catálogo: cada cuenta de prueba solo ve los que se siembran para ella
const retirarDificiles = () => env.DB.prepare("UPDATE setups SET dificultad = 'media' WHERE dificultad = 'dificil'").run();
beforeEach(async () => {
  await vaciarTablasRangos();
  await retirarDificiles();
});

const cuerpoTorneo = (zona = "Europe/Madrid") => ({ modo: "torneo", zona });

/** Un usuario nuevo, con `n` setups difíciles de un activo propio (2 al día) y su cuenta del competitivo. */
async function inscribir(o: { r?: (i: number) => number; zona?: string; n?: number } = {}) {
  const usuario = crypto.randomUUID();
  const t = await token({ sub: usuario });
  const activo = `tor${base}`;
  await retirarDificiles();
  await sembrarMes({ activo, base, n: o.n ?? 60, r: o.r, dificultad: "dificil", reserva });
  base += 100;
  const r = await pedir("POST", "/api/fondeo", { token: t, cuerpo: cuerpoTorneo(o.zona) });
  expect(r.status).toBe(201);
  return { usuario, t, activo, reto: await r.json<Reto>() };
}

const decidir = (t: string, sesion: string, setup: string, riesgo?: number) =>
  pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion, setup, decision: riesgo === undefined ? "no_entraria" : "entraria",
    ...(riesgo === undefined ? {} : { riesgo }) } });

async function jugar(t: string, reto: Reto, veces: number, riesgo?: number): Promise<Cuerpo> {
  let setup = reto.setupActual!;
  let cuerpo: Cuerpo | null = null;
  for (let i = 0; i < veces; i++) {
    const r = await decidir(t, reto.id, setup, riesgo);
    expect(r.status).toBe(201);
    cuerpo = await r.json<Cuerpo>();
    setup = cuerpo.reto.setupActual!;
  }
  return cuerpo!;
}

const torneoDe = (sesion: string) => env.DB.prepare("SELECT * FROM torneos_fondeo WHERE sesion = ?").bind(sesion)
  .first<{ temporada: string; usuario: string; zona: string; saldo: number; dias: number; estado: string; alcanzado: string; setups: number;
    maximo: number; caida: number; puntos: number }>();

it("inscribirse: 100.000 $ para todos, modo torneo y la fila de la temporada con la zona", async () => {
  const { usuario, reto } = await inscribir();
  expect(reto).toMatchObject({ capital: 10_000_000, saldo: 10_000_000, modo: "torneo", estilo: "mixto", activos: [], total: 60 });
  expect(reto.torneo).toEqual({ temporada: temporadaActual(Date.now()), cierra: new Date(finTemporada(temporadaActual(Date.now()))).toISOString(),
    dias: 0, diasMinimos: 10, setups: 0, setupsMinimos: 50, pct: 0, caida: 0, puntos: 0, puesto: 1, total: 1, motivo: "sin_apodo" });
  expect(await torneoDe(reto.id)).toMatchObject({ temporada: temporadaActual(Date.now()), usuario, zona: "Europe/Madrid", saldo: 10_000_000,
    dias: 0, estado: "en_curso", setups: 0, maximo: 10_000_000, caida: 0, puntos: 0 });
});

it("la cuenta: difíciles al azar de todos los activos y estilos, sin fáciles ni vistos, en orden de fecha", async () => {
  const usuario = crypto.randomUUID();
  const t = await token({ sub: usuario });
  const intradia = await sembrarMes({ activo: "torm01", base: 778_000, n: 30, dificultad: "dificil", reserva });
  const swing = await sembrarMes({ activo: "torm02", base: 778_100, n: 30, dificultad: "dificil", estilo: "swing", desde: "2019-06-01T00:00:00Z", reserva });
  await sembrarMes({ activo: "torm03", base: 778_200, n: 30, dificultad: "facil", reserva });
  await pedir("GET", "/api/yo", { token: t });   // crea el usuario
  const vista = intradia[0].id;
  const sesion = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, estado) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 'terminada')")
      .bind(sesion, usuario, new Date().toISOString()),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'entraria', 1, -1, ?)")
      .bind(usuario, sesion, vista, new Date().toISOString()),
  ]);
  const r = await pedir("POST", "/api/fondeo", { token: t, cuerpo: cuerpoTorneo() });
  expect(r.status).toBe(201);
  const { results } = await env.DB.prepare(
    "SELECT st.id, st.dificultad, st.momento FROM sesion_setups ss JOIN setups st ON st.id = ss.setup WHERE ss.sesion = ? ORDER BY ss.orden",
  ).bind((await r.json<Reto>()).id).all<{ id: string; dificultad: string; momento: string }>();
  expect(new Set(results.map((f) => f.id))).toEqual(new Set([...intradia.slice(1), ...swing].map((f) => f.id)));
  expect(results.map((f) => f.momento)).toEqual([...results.map((f) => f.momento)].sort());
});

it("no se eligen activos, estilo ni capital; la zona tiene que ser válida y hacen falta 50 difíciles sin ver", async () => {
  const t = await token();
  await sembrarMes({ activo: "torz01", base: 779_000, n: 49, dificultad: "dificil", reserva });
  const pedirTorneo = (cuerpo: Record<string, unknown>) => pedir("POST", "/api/fondeo", { token: t, cuerpo });
  for (const extra of [{ capital: 10_000 }, { estilo: "intradia" }, { activos: ["torz01"] }]) {
    expect((await pedirTorneo({ ...cuerpoTorneo(), ...extra })).status).toBe(400);
  }
  const sinZona = await pedirTorneo(cuerpoTorneo("Marte/Olympus"));
  expect([sinZona.status, (await sinZona.json<{ codigo: string }>()).codigo]).toEqual([400, "zona"]);
  const pocos = await pedirTorneo(cuerpoTorneo());   // 49 < 50
  expect([pocos.status, (await pocos.json<{ codigo: string }>()).codigo]).toEqual([422, "sin_setups"]);
});

it("una inscripción por temporada, también tras perderla; un reto libre abierto no la impide y siguen los dos", async () => {
  const usuario = crypto.randomUUID();
  const t = await token({ sub: usuario });
  await sembrarMes({ activo: "torl01", base: 779_200, n: 30 });
  await sembrarMes({ activo: "tort01", base: 779_300, n: 60, dificultad: "dificil", reserva });
  const libre = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["torl01"] } });
  expect(libre.status).toBe(201);
  const torneo = await pedir("POST", "/api/fondeo", { token: t, cuerpo: cuerpoTorneo("UTC") });
  expect(torneo.status).toBe(201);
  const idTorneo = (await torneo.json<Reto>()).id;
  expect(await (await pedir("GET", "/api/fondeo/actual", { token: t })).json()).toMatchObject({ modo: "libre" });
  expect(await (await pedir("GET", "/api/fondeo/actual?modo=torneo", { token: t })).json()).toMatchObject({ id: idTorneo, modo: "torneo" });
  expect((await pedir("POST", `/api/fondeo/${idTorneo}/abandonar`, { token: t })).status).toBe(200);
  const otra = await pedir("POST", "/api/fondeo", { token: t, cuerpo: cuerpoTorneo("UTC") });
  expect([otra.status, (await otra.json<{ codigo: string }>()).codigo]).toEqual([409, "ya_inscrito"]);
  expect((await pedir("GET", "/api/fondeo/actual?modo=otro", { token: t })).status).toBe(400);
});

it("el riesgo va del 0,25 % al 2 %", async () => {
  const { t, reto } = await inscribir();
  for (const riesgo of [2.5, 0.2, 0.1, 3]) expect((await decidir(t, reto.id, reto.setupActual!, riesgo)).status).toBe(400);
  expect((await decidir(t, reto.id, reto.setupActual!, 2)).status).toBe(201);
});

it("sin objetivo: pasar del +10 % no cierra la cuenta", async () => {
  const { t, reto } = await inscribir();
  const ultimo = await jugar(t, reto, 6, 2);   // +2 % seis veces ≈ +12,6 %
  expect(ultimo.final).toBeUndefined();
  expect(ultimo.reto.saldo).toBeGreaterThan(11_000_000);
  expect(ultimo.reto.setupActual).not.toBeNull();
  expect(await torneoDe(reto.id)).toMatchObject({ saldo: ultimo.reto.saldo, estado: "en_curso" });
});

it("romper el −10 % pierde la cuenta, y salirse también aunque vaya en positivo", async () => {
  const roto = await inscribir({ r: () => -5 });
  const cuerpo = await jugar(roto.t, roto.reto, 1, 2);   // −5 R × 2 % = −10 %
  expect(cuerpo.final?.motivo).toBe("limite_total");
  expect((await torneoDe(roto.reto.id))?.estado).toBe("perdida");

  const sale = await inscribir();
  await jugar(sale.t, sale.reto, 2, 1);
  expect((await pedir("POST", `/api/fondeo/${sale.reto.id}/abandonar`, { token: sale.t })).status).toBe(200);
  expect(await torneoDe(sale.reto.id)).toMatchObject({ estado: "perdida" });
  expect((await filaDeReto(env.DB, sale.reto.id))?.motivo).toBe("abandonado");
});

it("los días operados: dos entradas el mismo día suman 1 y «No entrar» no suma; como setup jugado, sí", async () => {
  const { t, reto } = await inscribir();
  let cuerpo = await jugar(t, reto, 1, 1);
  expect(cuerpo.reto.torneo).toMatchObject({ dias: 1, setups: 1 });
  cuerpo = await jugar(t, cuerpo.reto, 1, 1);
  expect(cuerpo.reto.torneo).toMatchObject({ dias: 1, setups: 2 });
  cuerpo = await jugar(t, cuerpo.reto, 1);   // no entra
  expect(cuerpo.reto.torneo).toMatchObject({ dias: 1, setups: 3 });
  expect(await torneoDe(reto.id)).toMatchObject({ dias: 1, setups: 3 });
});

it("el límite diario va por tu día real: −5 % en un mismo día pierde la cuenta; al día siguiente vuelve a empezar", async () => {
  const roto = await inscribir({ r: () => -1 });
  const cuerpo = await jugar(roto.t, roto.reto, 3, 2);   // −2 % tres veces: −5,9 % en el día
  expect(cuerpo.final?.motivo).toBe("limite_diario");
  expect((await torneoDe(roto.reto.id))?.estado).toBe("perdida");

  const sigue = await inscribir({ r: () => -1 });
  const dos = await jugar(sigue.t, sigue.reto, 2, 2);
  await env.DB.prepare("UPDATE retos_fondeo SET dia = '2000-01-01' WHERE sesion = ?").bind(sigue.reto.id).run();   // lo de ayer
  const tercera = await jugar(sigue.t, dos.reto, 1, 2);
  expect(tercera.final).toBeUndefined();
  expect(tercera.reto.saldo).toBe(9_411_920);
});

it("la peor caída desde el máximo y los puntos (rentabilidad − ½ caída); el límite total es fijo en 90.000 $", async () => {
  const { t, reto } = await inscribir({ r: (i) => (i === 0 ? 5 : -6) });
  const uno = await jugar(t, reto, 1, 2);       // +10 %: 110.000 $
  const cuerpo = await jugar(t, uno.reto, 1, 2);   // −12 %: 96.800 $
  expect(cuerpo.final).toBeUndefined();         // a un 12 % del máximo, pero por encima de 90.000 $
  expect(cuerpo.reto.saldo).toBe(9_680_000);
  expect(cuerpo.reto.torneo).toMatchObject({ setups: 2, pct: -3.2, caida: 12, puntos: -9.2 });
  expect(await torneoDe(reto.id)).toMatchObject({ maximo: 11_000_000, caida: 12, puntos: -9.2, setups: 2 });
});

it("si se acaban los setups de la cuenta, termina y sigue en el ranking con sus puntos", async () => {
  const { t, reto } = await inscribir({ n: 50 });
  await env.DB.prepare("DELETE FROM sesion_setups WHERE sesion = ? AND orden >= 3").bind(reto.id).run();   // que le queden 3
  const cuerpo = await jugar(t, reto, 3, 1);
  expect(cuerpo.final?.motivo).toBe("fin_mes");
  expect(await torneoDe(reto.id)).toMatchObject({ estado: "terminada", setups: 3, puntos: 3.03 });   // +1 % tres veces, sin caída
  expect(cuerpo.reto.torneo).toMatchObject({ puntos: 3.03, motivo: "sin_apodo", puesto: 1 });
});

it("otra fecha local suma otro día, contada en la zona fijada al inscribirse", async () => {
  const { usuario, reto } = await inscribir({ zona: "Pacific/Auckland" });
  const t = (await filaTorneo(env.DB, reto.id))!;
  expect(await anotarJugadaTorneo(env.DB, reto.id, t, true, 10_010_000, null, Date.parse("2026-11-02T12:00:00Z"))).toBe(1);
  expect(await anotarJugadaTorneo(env.DB, reto.id, t, true, 10_020_000, null, Date.parse("2026-11-02T13:00:00Z"))).toBe(1);
  expect(await anotarJugadaTorneo(env.DB, reto.id, t, false, 10_020_000, null, Date.parse("2026-11-04T13:00:00Z"))).toBe(1);
  expect(await anotarJugadaTorneo(env.DB, reto.id, t, true, 10_030_000, null, Date.parse("2026-11-03T12:00:00Z"))).toBe(2);
  const { results } = await env.DB.prepare("SELECT fecha FROM dias_torneo WHERE usuario = ? ORDER BY fecha").bind(usuario).all<{ fecha: string }>();
  expect(results.map((f) => f.fecha)).toEqual(["2026-11-03", "2026-11-04"]);   // en Auckland ya es el día siguiente
});

it("el saldo de la fila guarda cuándo cambió (para los empates); sin cambio de saldo no se mueve", async () => {
  const { reto } = await inscribir();
  const t = (await filaTorneo(env.DB, reto.id))!;
  await anotarJugadaTorneo(env.DB, reto.id, t, true, 10_100_000, null, Date.parse("2026-11-02T12:00:00Z"));
  await anotarJugadaTorneo(env.DB, reto.id, t, false, 10_100_000, null, Date.parse("2026-11-02T13:00:00Z"));
  expect((await torneoDe(reto.id))?.alcanzado).toBe("2026-11-02T12:00:00.000Z");
});

it("sin inactividad: una cuenta sin jugar en 40 días sigue abierta", async () => {
  const { t, reto } = await inscribir();
  await env.DB.prepare("UPDATE retos_fondeo SET ultima = ? WHERE sesion = ?").bind(new Date(Date.now() - 40 * 86_400_000).toISOString(), reto.id).run();
  const r = await pedir("GET", "/api/fondeo/actual?modo=torneo", { token: t });
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ id: reto.id, torneo: { dias: 0 } });
});

it("al acabar la temporada, la tarea cierra las cuentas abiertas con su %; las de la temporada en curso, no", async () => {
  const pasada = await inscribir();
  await jugar(pasada.t, pasada.reto, 1, 1);
  await env.DB.prepare("UPDATE torneos_fondeo SET temporada = '2026-T4' WHERE sesion = ?").bind(pasada.reto.id).run();
  const actual = await inscribir();
  expect(await cerrarTemporada(env.DB, Date.now())).toBe(1);
  const f = (await filaDeReto(env.DB, pasada.reto.id))!;
  expect(f).toMatchObject({ motivo: "fin_temporada", pct: 1, terminada: "2026-09-01T00:00:00.000Z" });
  expect((await torneoDe(pasada.reto.id))?.estado).toBe("terminada");
  const sesion = await env.DB.prepare("SELECT estado FROM sesiones WHERE id = ?").bind(pasada.reto.id).first<{ estado: string }>();
  expect(sesion?.estado).toBe("terminada");
  expect((await filaDeReto(env.DB, actual.reto.id))?.motivo).toBeNull();
  expect(await cerrarTemporada(env.DB, Date.now())).toBe(0);
});

it("sin la tarea, responder tras el final de la temporada da 409 y la cuenta queda cerrada con su saldo", async () => {
  const { t, reto } = await inscribir();
  const cuerpo = await jugar(t, reto, 1, 1);
  await env.DB.prepare("UPDATE torneos_fondeo SET temporada = '2026-T4' WHERE sesion = ?").bind(reto.id).run();
  const r = await decidir(t, reto.id, cuerpo.reto.setupActual!, 1);
  expect([r.status, (await r.json<{ codigo: string }>()).codigo]).toEqual([409, "temporada_cerrada"]);
  expect(await filaDeReto(env.DB, reto.id)).toMatchObject({ motivo: "fin_temporada", saldo: cuerpo.reto.saldo });
  expect((await torneoDe(reto.id))?.estado).toBe("terminada");
  expect((await pedir("GET", "/api/fondeo/actual?modo=torneo", { token: t })).status).toBe(204);
});

it("el historial y el final llevan el modo, y en el torneo su temporada y estado", async () => {
  const { t, reto } = await inscribir({ r: () => -5 });
  await jugar(t, reto, 1, 2);
  const historial = await (await pedir("GET", "/api/fondeo", { token: t })).json<Record<string, unknown>[]>();
  expect(historial[0]).toMatchObject({ id: reto.id, modo: "torneo", temporada: temporadaActual(Date.now()), estadoTorneo: "perdida" });
  const final = await (await pedir("GET", `/api/fondeo/${reto.id}`, { token: t })).json();
  expect(final).toMatchObject({ modo: "torneo", temporada: temporadaActual(Date.now()), estadoTorneo: "perdida", motivo: "limite_total",
    torneo: { setups: 1, setupsMinimos: 50, dias: 1, diasMinimos: 10, pct: -10, caida: 10, puntos: -15, motivo: "perdida" } });
});

it("un reto libre nunca saca los setups de la cuenta del torneo abierta (ni al revés)", async () => {
  const { t, activo, reto } = await inscribir();
  const libre = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: [activo] } });
  expect([201, 422]).toContain(libre.status);
  const { results } = await env.DB.prepare(
    `SELECT a.setup FROM sesion_setups a JOIN sesion_setups b ON b.setup = a.setup JOIN sesiones s ON s.id = b.sesion
     WHERE a.sesion = ? AND b.sesion <> a.sesion AND s.tipo = 'fondeo'`,
  ).bind(reto.id).all();
  expect(results).toEqual([]);
});

it("si la petición falla tras la decisión que rompe el −10 %, la cuenta del torneo no se queda abierta en el ranking", async () => {
  const { t, reto } = await inscribir({ r: () => -5 });
  await env.DB.exec("CREATE TRIGGER falla_cierre BEFORE UPDATE OF estado ON sesiones WHEN NEW.estado = 'terminada' BEGIN SELECT RAISE(ABORT, 'falla'); END");
  try {
    expect((await decidir(t, reto.id, reto.setupActual!, 2)).status).toBe(500);
  } finally {
    await env.DB.exec("DROP TRIGGER falla_cierre");
  }
  const fila = await env.DB.prepare("SELECT f.motivo, f.saldo AS saldo_reto, t.estado, t.saldo FROM retos_fondeo f JOIN torneos_fondeo t ON t.sesion = f.sesion WHERE f.sesion = ?")
    .bind(reto.id).first<{ motivo: MotivoFinal | null; saldo_reto: number; estado: string; saldo: number }>();
  expect([fila?.estado, fila?.saldo]).toEqual([estadoTrasFinal(fila!.motivo), fila?.saldo_reto]);
});

it("salirse pierde la cuenta en el mismo paso que cierra el reto", async () => {
  const { t, reto } = await inscribir();
  await env.DB.exec("CREATE TRIGGER falla_cierre BEFORE UPDATE OF estado ON torneos_fondeo WHEN NEW.estado = 'perdida' BEGIN SELECT RAISE(ABORT, 'falla'); END");
  try {
    expect((await pedir("POST", `/api/fondeo/${reto.id}/abandonar`, { token: t })).status).toBe(500);
  } finally {
    await env.DB.exec("DROP TRIGGER falla_cierre");
  }
  const fila = await env.DB.prepare("SELECT f.motivo, t.estado FROM retos_fondeo f JOIN torneos_fondeo t ON t.sesion = f.sesion WHERE f.sesion = ?")
    .bind(reto.id).first<{ motivo: MotivoFinal | null; estado: string }>();
  expect(fila?.estado).toBe(estadoTrasFinal(fila!.motivo));
});
