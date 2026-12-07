import {
  type DecisionRevelada, type Glicko, MARGEN_INICIAL, PUNTUACION_INICIAL, SIN_RESPUESTA, VOLATILIDAD_INICIAL, envejecer, fechaUtc, jugarPartida,
  periodoDe, rangoDe, setupInicial, sumarDias,
} from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { puntuarPendientes } from "../src/puntuacion";
import {
  TOPE_CONSULTAS, contarConsultas, decodificarSub, fila, idPrueba, nuevaSesion, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos,
  sembrarFilas, sembrarMes, sembrarReserva, token, vaciarTablasRangos,
} from "./ayudas";
import { RESERVA_COMPETICION } from "../src/catalogo";

// El almacenamiento dura todo el fichero: cada prueba usa usuarios nuevos y setups de un activo propio («punNN»), y el
// examen, que saca de todo el catálogo, solo ve los de la prueba.
beforeEach(async () => {
  await vaciarTablasRangos();
  await retirarCatalogo();
});

interface Vista { puntuacion: number; rango: string; division: number; calibrando: number | null; leyenda: boolean }
interface Cambio { cambio: number; antes: Vista; despues: Vista }

const DIA_MS = 86_400_000;
const INICIAL: Glicko = { puntuacion: PUNTUACION_INICIAL, margen: MARGEN_INICIAL, volatilidad: VOLATILIDAD_INICIAL };
const iso = (instante: number) => new Date(instante).toISOString();

/** La decisión de nivel 2 como la juega la API: los setups de prueba son fáciles y dan +1,17 R a la compra y −1,03 R a la venta. */
const decision = (setup: string, d: string): DecisionRevelada => ({
  setup, nivel: 2, decision: d, direccion: "compra", rCompra: 1.17, rVenta: -1.03,
  categorias: { activo: "", estrategia: "", tendencia: "", volatilidad: "", sesion: "", dificultad: "facil" },
});

/** `n` setups de un activo propio, con sus ficheros: así una sesión con ese filtro saca justo esos. */
async function setups(activo: string, base: number, n: number, cambios: Parameters<typeof fila>[1] = {}) {
  const filas = Array.from({ length: n }, (_, i) => fila(base + i, { activo, ...cambios }));
  await sembrarCompletos(filas);
  return filas;
}

/** Lo que siembra una prueba para el examen, que solo saca difíciles. */
const DIFICIL = { dificultad: "dificil", reserva: RESERVA_COMPETICION } as const;

/**
 * Una sesión de nivel 2 con sus respuestas pendientes, puesta a mano (como las que deja un invitado al registrarse o un
 * «terminar» que no llega): un examen ya cerrado o un entrenamiento. Las respuestas, de segundo en segundo desde `creada`.
 */
async function aMano(usuario: string, tipo: "examen" | "entrenamiento", respuestas: { setup: string; decision: string }[],
                     creada = Date.now() - 3_600_000): Promise<string> {
  const sesion = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, ?, 2, '{}', ?, ?, ?)")
      .bind(sesion, usuario, tipo, iso(creada), tipo === "examen" ? 30 : respuestas.length, tipo === "examen" ? "terminada" : "en_curso"),
    ...respuestas.map((r, i) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 2, ?, 1.17, -1.03, ?)",
    ).bind(usuario, sesion, r.setup, r.decision, iso(creada + i * 1000))),
  ]);
  return sesion;
}

const respuesta = (sesion: string, setup: string) =>
  env.DB.prepare("SELECT puntua, puntos FROM respuestas WHERE sesion = ? AND setup = ?").bind(sesion, setup)
    .first<{ puntua: number | null; puntos: number | null }>();
const puntuacionDe = (usuario: string) =>
  env.DB.prepare("SELECT puntuacion, margen, volatilidad, partidas FROM puntuaciones WHERE usuario = ?").bind(usuario)
    .first<{ puntuacion: number; margen: number; volatilidad: number; partidas: number }>();
const setupDe = (setup: string) =>
  env.DB.prepare("SELECT nivel, puntuacion, margen, partidas FROM puntuaciones_setups WHERE setup = ?").bind(setup)
    .all<{ nivel: number; puntuacion: number; margen: number; partidas: number }>().then((r) => r.results);
const aciertosDe = (usuario: string) =>
  env.DB.prepare("SELECT mes, buenas, decisiones, pct FROM aciertos_mes WHERE usuario = ?").bind(usuario).all().then((r) => r.results);
const semanasDe = (usuario: string) =>
  env.DB.prepare("SELECT semana FROM diario_semanas WHERE usuario = ?").bind(usuario).all().then((r) => r.results);
const rango = (t: string) => pedir("GET", "/api/yo/rango", { token: t });
const terminar = (t: string, sesion: string) => pedir("POST", `/api/sesiones/${sesion}/terminar`, { token: t });

describe("solo puntúa el examen (spec del 2026-10-29, §4.2)", () => {
  it("Entrenar, en nivel 1 y en nivel 2, deja la respuesta en «no puntúa»: ni puntuación, ni setup, ni % del mes, ni puntos", async () => {
    const [a] = await setups("pun01", 10_000, 1);
    const [b] = await setups("pun02", 10_100, 1);
    const t = await token();
    const id = decodificarSub(t);
    for (const [f, nivel, d] of [[a, 1, "entraria"], [b, 2, "compra"]] as const) {
      const s = await nuevaSesion(t, { nivel, filtros: { activos: [f.activo] } });
      const r = await responder(t, s.id, f.id, d);
      expect(r.status).toBe(201);
      expect(await r.json()).not.toHaveProperty("puntuacion");
      expect(await respuesta(s.id, f.id)).toEqual({ puntua: 0, puntos: null });
      const otra = await responder(t, s.id, f.id, d);   // el reintento de la app: lo guardado, sin puntos
      expect(otra.status).toBe(409);
      expect(await otra.json()).toMatchObject({ codigo: "respondido", decision: d, puntos: null });
    }
    expect(await puntuacionDe(id)).toBeNull();
    expect([...await setupDe(a.id), ...await setupDe(b.id)]).toEqual([]);
    expect(await aciertosDe(id)).toEqual([]);
    expect((await (await rango(t)).json<Vista>()).calibrando).toBe(0);
  });

  it("el fondeo deja la respuesta en «no puntúa» y no devuelve puntos, tampoco en el 409 «respondido»", async () => {
    await sembrarMes({ activo: "pun03", base: 10_200, n: 30 });
    const t = await token();
    const id = decodificarSub(t);
    const reto = await (await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["pun03"] } }))
      .json<{ id: string; setupActual: string }>();
    const cuerpo = { sesion: reto.id, setup: reto.setupActual, decision: "entraria", riesgo: 1 };
    const r = await pedir("POST", "/api/respuestas", { token: t, cuerpo });
    expect(r.status).toBe(201);
    expect(await r.json()).not.toHaveProperty("puntuacion");
    expect(await respuesta(reto.id, reto.setupActual)).toEqual({ puntua: 0, puntos: null });
    const otra = await pedir("POST", "/api/respuestas", { token: t, cuerpo });
    expect(otra.status).toBe(409);
    expect(await otra.json()).toMatchObject({ codigo: "respondido", puntos: null });
    expect(await puntuacionDe(id)).toBeNull();
    expect(await aciertosDe(id)).toEqual([]);
  });

  it("responder en Entrenar o en el fondeo puntúa un examen cerrado que quedó pendiente, pero no enseña el cambio", async () => {
    const [f] = await setups("pun04", 10_300, 3);
    await sembrarMes({ activo: "pun05", base: 10_400, n: 30 });
    const t = await token();
    const id = decodificarSub(t);
    const primero = await aMano(id, "examen", [{ setup: f.id, decision: "compra" }]);
    const s = await nuevaSesion(t, { nivel: 2, filtros: { activos: ["pun04"] } });
    const [x, y] = s.setups.filter((setup) => setup !== f.id);
    const r = await responder(t, s.id, x, "compra");
    expect(r.status).toBe(201);
    expect(await r.json()).not.toHaveProperty("puntuacion");
    expect((await respuesta(primero, f.id))!.puntua).toBe(1);

    const segundo = await aMano(id, "examen", [{ setup: y, decision: "compra" }]);
    const reto = await (await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["pun05"] } }))
      .json<{ id: string; setupActual: string }>();
    const rf = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: reto.id, setup: reto.setupActual, decision: "entraria", riesgo: 1 } });
    expect(rf.status).toBe(201);
    expect(await rf.json()).not.toHaveProperty("puntuacion");
    expect((await respuesta(segundo, y))!.puntua).toBe(1);
    expect((await puntuacionDe(id))?.partidas).toBe(2);
  });
});

describe("examen", () => {
  it("la primera respuesta de un registrado puntúa: parte de 1500 y guarda el usuario, el setup en su nivel y la respuesta", async () => {
    const [f] = await setups("pun32", 13_400, 1);
    const id = decodificarSub(await token());
    const sesion = await aMano(id, "examen", [{ setup: f.id, decision: "compra" }]);
    const { porSetup, cambio } = await puntuarPendientes(env.DB, { id, anonimo: false }, Date.now());
    const esperado = jugarPartida(INICIAL, setupInicial(2, "facil"), decision(f.id, "compra"));
    const nueva = Math.round(esperado.usuario.puntuacion);
    expect(cambio!.antes).toEqual({ puntuacion: 1500, rango: "intermedio", division: 2, calibrando: 0, leyenda: false });
    const { siguiente: _, ...delRango } = rangoDe(nueva);
    expect(cambio!.despues).toEqual({ puntuacion: nueva, ...delRango, calibrando: 1, leyenda: false });
    expect(cambio!.cambio).toBe(nueva - 1500);
    expect(cambio!.cambio).toBeGreaterThan(0);   // ganaba la compra y compró: acierto
    expect(porSetup).toEqual(new Map([[f.id, nueva - 1500]]));

    const u = await puntuacionDe(id);
    expect(u?.partidas).toBe(1);
    expect(u!.puntuacion).toBeCloseTo(esperado.usuario.puntuacion, 6);
    expect(u!.margen).toBeCloseTo(esperado.usuario.margen, 6);
    const [st, ...otros] = await setupDe(f.id);
    expect(otros).toEqual([]);
    expect(st).toMatchObject({ nivel: 2, partidas: 1 });
    expect(st.puntuacion).toBeCloseTo(esperado.setup.puntuacion, 6);
    expect(await respuesta(sesion, f.id)).toEqual({ puntua: 1, puntos: nueva - 1500 });
  });

  it("con 20 partidas termina la calibración: con 19 es «calibrando 19» y con la 20.ª, null", async () => {
    const filas = Array.from({ length: 20 }, (_, i) => fila(13_500 + i, { activo: "pun33" }));
    await sembrarFilas(filas);
    const t = await token();
    const id = decodificarSub(t);
    await aMano(id, "examen", filas.slice(0, 19).map((f) => ({ setup: f.id, decision: "no_operar" })), Date.now() - 7_200_000);
    expect((await (await rango(t)).json<Vista>()).calibrando).toBe(19);
    await aMano(id, "examen", [{ setup: filas[19].id, decision: "no_operar" }]);
    expect((await (await rango(t)).json<Vista>()).calibrando).toBeNull();
  });

  it("las respuestas no puntúan hasta cerrarlo; «terminar» las puntúa en orden y devuelve los puntos por setup", async () => {
    await setups("pun06", 10_500, 40, DIFICIL);
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevoExamen(t);
    const decisiones = ["compra", "venta", "no_operar", "compra"];
    for (const [i, d] of decisiones.entries()) expect((await responder(t, e.id, e.setups[i], d)).status).toBe(201);
    const respondidos = e.setups.slice(0, decisiones.length);
    expect((await rango(t)).status).toBe(200);   // ni «Tu rango» las puntúa con el examen abierto
    for (const x of respondidos) expect(await respuesta(e.id, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();

    const r = await terminar(t, e.id);
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ puntos: Record<string, number>; puntuacion: Cambio; respondidas: number;
      puntosSinRespuesta: { setups: number; puntos: number } | null }>();
    // cada una es su propia partida, en el orden en que se respondió: el orden cambia el resultado; después, las 26 que
    // faltaban, cada una una partida perdida contra su setup (decidido el 2026-10-31)
    let u = INICIAL;
    const esperados: Record<string, number> = {};
    for (const [i, d] of decisiones.entries()) {
      const p = jugarPartida(u, setupInicial(2, "dificil"), decision(respondidos[i], d));
      esperados[respondidos[i]] = Math.round(p.usuario.puntuacion) - Math.round(u.puntuacion);
      u = p.usuario;
    }
    for (const x of e.setups.slice(decisiones.length)) u = jugarPartida(u, setupInicial(2, "dificil"), decision(x, SIN_RESPUESTA)).usuario;
    expect(cuerpo.respondidas).toBe(4);
    expect(cuerpo.puntos).toEqual(esperados);   // los puntos de cada setup, solo de los contestados
    expect(cuerpo.puntuacion).toMatchObject({ cambio: Math.round(u.puntuacion) - 1500, antes: { puntuacion: 1500, calibrando: 0 },
                                              despues: { puntuacion: Math.round(u.puntuacion), calibrando: null } });
    expect((await puntuacionDe(id))!.puntuacion).toBeCloseTo(u.puntuacion, 6);
    for (const x of respondidos) expect(await respuesta(e.id, x)).toEqual({ puntua: 1, puntos: esperados[x] });
    // y, aparte, lo que restaron las 26 que faltaban: con lo de las contestadas, suma el cambio (auditoría del 2026-11-04, §6.3)
    const deContestadas = Object.values(esperados).reduce((a, b) => a + b, 0);
    expect(cuerpo.puntosSinRespuesta).toEqual({ setups: 26, puntos: cuerpo.puntuacion.cambio - deContestadas });
    expect(cuerpo.puntosSinRespuesta!.puntos).toBeLessThan(0);

    const revision = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
    expect(revision.puntos).toEqual(esperados);
    expect(revision.puntosSinRespuesta).toEqual(cuerpo.puntosSinRespuesta);
    expect(revision).not.toHaveProperty("puntuacion");
    const otra = await (await terminar(t, e.id)).json();   // idempotente: nada nuevo que puntuar
    expect(otra).toMatchObject({ puntos: esperados, puntuacion: null });
    const resultado = await (await pedir("GET", `/api/sesiones/${e.id}/setups/${respondidos[0]}/resultado`, { token: t })).json();
    expect(resultado.puntos).toBe(esperados[respondidos[0]]);
  });

  it("al responder el último, el examen se cierra solo pero no puntúa: lo puntúa «terminar», con el cambio y todos los puntos", async () => {
    await setups("pun07", 10_600, 30, DIFICIL);
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevoExamen(t);
    for (const x of e.setups) expect((await responder(t, e.id, x, "no_operar")).status).toBe(201);
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);   // se cerró solo
    for (const x of e.setups) expect(await respuesta(e.id, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();

    const cuerpo = await (await terminar(t, e.id)).json<{ puntos: Record<string, number>; puntuacion: Cambio | null; puntosSinRespuesta: unknown }>();
    expect(Object.keys(cuerpo.puntos).sort()).toEqual([...e.setups].sort());
    expect(cuerpo.puntosSinRespuesta).toBeNull();   // completo: no faltaba ninguno
    const final = Math.round((await puntuacionDe(id))!.puntuacion);
    expect(cuerpo.puntuacion).toEqual({ cambio: final - 1500, antes: expect.objectContaining({ puntuacion: 1500, calibrando: 0 }),
                                        despues: expect.objectContaining({ puntuacion: final, calibrando: null }) });
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBe(1);
  });

  it("si se pierde la respuesta de «terminar», la revisión puntúa antes y sale con todos los puntos", async () => {
    await setups("pun26", 12_500, 30, DIFICIL);
    const t = await token();
    const e = await nuevoExamen(t);
    for (const x of e.setups) expect((await responder(t, e.id, x, "venta")).status).toBe(201);   // se cierra solo
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBeNull();
    const revision = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json<{ puntos: Record<string, number> }>();
    expect(Object.keys(revision.puntos).sort()).toEqual([...e.setups].sort());
    expect(revision).not.toHaveProperty("puntuacion");
    for (const x of e.setups) expect(await respuesta(e.id, x)).toEqual({ puntua: 1, puntos: revision.puntos[x] });
    const resultado = await (await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[0]}/resultado`, { token: t })).json();
    expect(resultado.puntos).toBe(revision.puntos[e.setups[0]]);
    const otra = await (await terminar(t, e.id)).json();   // un «terminar» que llega tarde: puntos completos, nada nuevo
    expect(otra).toMatchObject({ puntos: revision.puntos, puntuacion: null });
  });

  it("si la app no llega a pedir «terminar», el examen cerrado solo puntúa en la siguiente llamada que puntúe", async () => {
    await setups("pun25", 12_400, 30, DIFICIL);
    const t = await token();
    const e = await nuevoExamen(t);
    for (const x of e.setups) expect((await responder(t, e.id, x, "compra")).status).toBe(201);
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBeNull();
    expect((await (await rango(t)).json<Vista>()).calibrando).toBeNull();   // 30 partidas: calibración terminada
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBe(1);
  });

  it("registrarse con un examen a medias: lo de Entrenar no puntúa, y el examen sigue pendiente tras «Tu rango» y puntúa al cerrarlo", async () => {
    await setups("pun08", 10_700, 2);    // lo jugado como invitado
    await setups("pun09", 10_800, 40, DIFICIL);   // el examen
    const sub = crypto.randomUUID();
    const inv = await token({ sub, proveedor: "anonymous" });
    const s = await nuevaSesion(inv, { tamano: 2, filtros: { activos: ["pun08"] } });
    for (const x of s.setups) expect((await responder(inv, s.id, x, "entraria")).status).toBe(201);
    const reg = await token({ sub });   // vincula Google: la cuenta pasa a registrada en su siguiente petición
    const e = await nuevoExamen(reg);
    const delExamen = e.setups.slice(0, 2);
    for (const x of delExamen) expect((await responder(reg, e.id, x, "compra")).status).toBe(201);

    const vista = await (await rango(reg)).json<Vista>();
    expect(vista.calibrando).toBe(0);
    for (const x of s.setups) expect(await respuesta(s.id, x)).toEqual({ puntua: 0, puntos: null });
    for (const x of delExamen) expect(await respuesta(e.id, x)).toEqual({ puntua: null, puntos: null });

    const fin = await (await terminar(reg, e.id)).json<{ puntos: Record<string, number>; puntuacion: Cambio }>();
    expect(Object.keys(fin.puntos).sort()).toEqual([...delExamen].sort());
    expect(fin.puntuacion).toMatchObject({ antes: { calibrando: 0 }, despues: { calibrando: null } });   // y las 28 que faltaban, perdidas
    for (const x of delExamen) expect((await respuesta(e.id, x))!.puntua).toBe(1);
  });
});

describe("una vez por setup", () => {
  it("un setup ya puntuado en un examen no vuelve a puntuar en otro: puntua = 0 y no cambia nada", async () => {
    const [f] = await setups("pun10", 10_900, 1);
    const id = decodificarSub(await token());
    const primero = await aMano(id, "examen", [{ setup: f.id, decision: "compra" }], Date.now() - 7_200_000);
    await puntuarPendientes(env.DB, { id, anonimo: false }, Date.now());
    expect((await respuesta(primero, f.id))!.puntua).toBe(1);
    const [usuario, setup, mes] = [await puntuacionDe(id), await setupDe(f.id), await aciertosDe(id)];
    const otro = await aMano(id, "examen", [{ setup: f.id, decision: "venta" }]);
    expect((await puntuarPendientes(env.DB, { id, anonimo: false }, Date.now())).cambio).toBeNull();
    expect(await respuesta(otro, f.id)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(id)).toEqual(usuario);
    expect(await setupDe(f.id)).toEqual(setup);
    expect(await aciertosDe(id)).toEqual(mes);
  });

  it("tampoco si antes se vio en Entrenar, aunque las dos respuestas se puntúen en la misma llamada", async () => {
    const [f] = await setups("pun11", 11_000, 1);
    const id = decodificarSub(await token());
    const entrenar = await aMano(id, "entrenamiento", [{ setup: f.id, decision: "compra" }], Date.now() - 7_200_000);
    const e = await aMano(id, "examen", [{ setup: f.id, decision: "compra" }]);
    expect((await puntuarPendientes(env.DB, { id, anonimo: false }, Date.now())).cambio).toBeNull();
    expect(await respuesta(entrenar, f.id)).toEqual({ puntua: 0, puntos: null });
    expect(await respuesta(e, f.id)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();
  });

  it("un difícil ya puntuado no vuelve a puntuar aunque hayan pasado 200 días (sin repetidos: decidido el 2026-10-31)", async () => {
    const [f] = await setups("pun36", 13_800, 1, DIFICIL);
    const id = decodificarSub(await token());
    const ahora = Date.now();
    const antes = await aMano(id, "examen", [{ setup: f.id, decision: "compra" }], ahora - 200 * DIA_MS);
    await puntuarPendientes(env.DB, { id, anonimo: false }, ahora);
    expect((await respuesta(antes, f.id))!.puntua).toBe(1);
    const [usuario, setup, mes] = [await puntuacionDe(id), await setupDe(f.id), await aciertosDe(id)];
    const e = await aMano(id, "examen", [{ setup: f.id, decision: "compra" }]);   // llegó a otro examen (una carrera)
    expect((await puntuarPendientes(env.DB, { id, anonimo: false }, ahora)).cambio).toBeNull();
    expect(await respuesta(e, f.id)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(id)).toEqual(usuario);
    expect(await setupDe(f.id)).toEqual(setup);
    expect(await aciertosDe(id)).toEqual(mes);
  });
});

describe("los setups sin contestar de un examen cerrado (decidido el 2026-10-31)", () => {
  it("«Terminar ahora» con 5 respuestas: las 25 que faltan cuentan como falladas en el % y como partidas perdidas", async () => {
    await setups("pun37", 13_900, 60, DIFICIL);   // 30 para este examen y 30 para el siguiente
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevoExamen(t);
    const contestados = e.setups.slice(0, 5);
    for (const x of contestados) expect((await responder(t, e.id, x, "compra")).status).toBe(201);   // ganaba la compra: 5 aciertos
    const r = await (await terminar(t, e.id)).json<{ respondidas: number; puntos: Record<string, number>; puntuacion: Cambio }>();
    expect(r.respondidas).toBe(5);
    expect(Object.keys(r.puntos).sort()).toEqual([...contestados].sort());   // los puntos de cada setup, solo de los contestados
    expect(r.puntuacion.despues.calibrando).toBeNull();   // 30 partidas: también las 25 perdidas
    expect((await puntuacionDe(id))!.partidas).toBe(30);
    const mes = periodoDe("mes", Date.now()).clave;
    expect(await aciertosDe(id)).toEqual([{ mes, buenas: 5, decisiones: 30, pct: 16.67 }]);

    // no salen en el historial ni en Progreso, y no vuelven a salir en otro examen
    const historial = await (await pedir("GET", "/api/examenes", { token: t })).json<{ id: string; respondidas: number }[]>();
    expect(historial.find((x) => x.id === e.id)?.respondidas).toBe(5);
    const progreso = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: t })).json<{ decisiones: { setup: string }[] }>();
    expect(progreso.decisiones.map((d) => d.setup).sort()).toEqual([...contestados].sort());
    expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[10]}/resultado`, { token: t })).status).toBe(404);
    const siguiente = await nuevoExamen(t);
    expect(siguiente.setups.filter((x) => e.setups.includes(x))).toEqual([]);

    // un «terminar» repetido no cuenta nada más
    expect((await (await terminar(t, e.id)).json<{ puntuacion: Cambio | null }>()).puntuacion).toBeNull();
    expect(await aciertosDe(id)).toEqual([{ mes, buenas: 5, decisiones: 30, pct: 16.67 }]);
  });

  it("no cuentan para el límite de respuestas por minuto: tras «Terminar ahora» se sigue entrenando", async () => {
    await setups("pun38", 14_000, 30, DIFICIL);
    await setups("pun38", 14_050, 1);   // el de Entrenar, del catálogo público
    const t = await token();
    const e = await nuevoExamen(t);
    expect((await responder(t, e.id, e.setups[0], "compra")).status).toBe(201);
    expect((await terminar(t, e.id)).status).toBe(200);   // 29 sin contestar, ahora mismo
    const s = await nuevaSesion(t, { nivel: 2, tamano: 10, filtros: { activos: ["pun38"] } });
    expect((await responder(t, s.id, s.setups[0], "compra")).status).toBe(201);
  });

  it("un examen completo no añade nada: sus 30 decisiones son las contestadas", async () => {
    await setups("pun39", 14_100, 30, DIFICIL);
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevoExamen(t);
    for (const [i, x] of e.setups.entries()) expect((await responder(t, e.id, x, i < 10 ? "compra" : "venta")).status).toBe(201);
    expect((await terminar(t, e.id)).status).toBe(200);
    expect(await aciertosDe(id)).toEqual([{ mes: periodoDe("mes", Date.now()).clave, buenas: 10, decisiones: 30, pct: 33.33 }]);
    expect((await puntuacionDe(id))!.partidas).toBe(30);
  });
});

describe("reto diario", () => {
  beforeEach(async () => {
    await env.DB.batch(["retos_diarios_setups", "retos_diarios", "reserva_diario", "diarios_jugados"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  });

  /** Empieza el reto de esa fecha y responde sus 5 setups; devuelve también el cuerpo de la 5.ª respuesta. */
  async function jugarDiario(t: string, fecha: string): Promise<{ sesion: string; setups: string[]; quinta: unknown }> {
    const reto = await (await pedir("POST", "/api/diario", { token: t, cuerpo: { fecha } })).json<{ sesion: string; setups: string[] }>();
    let quinta: unknown = null;
    for (const x of reto.setups) {
      const r = await responder(t, reto.sesion, x, "entraria");
      expect(r.status).toBe(201);
      quinta = await r.json();
    }
    return { ...reto, quinta };
  }

  it("completo no puntúa: ni puntos al acabar, ni puntuación, ni su semana, ni el % del mes", async () => {
    await sembrarReserva(8, 20, 60_000);
    const t = await token();
    const id = decodificarSub(t);
    const { sesion, setups: delReto, quinta } = await jugarDiario(t, fechaUtc(Date.now()));
    expect(quinta).toEqual({ ok: true, completado: true });
    for (const x of delReto) expect(await respuesta(sesion, x)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();
    expect(await semanasDe(id)).toEqual([]);
    expect(await aciertosDe(id)).toEqual([]);
    const resultado = await (await pedir("GET", `/api/sesiones/${sesion}/setups/${delReto[0]}/resultado`, { token: t })).json();
    expect(resultado.puntos).toBeNull();
  });

  it("el invitado que lo completa y se registra: sus respuestas pasan a «no puntúa» y no aparece ninguna semana", async () => {
    await sembrarReserva(8, 20, 61_000);
    const sub = crypto.randomUUID();
    const inv = await token({ sub, proveedor: "anonymous" });
    const { sesion, setups: delReto, quinta } = await jugarDiario(inv, fechaUtc(Date.now()));
    expect(quinta).toEqual({ ok: true, completado: true });
    for (const x of delReto) expect(await respuesta(sesion, x)).toEqual({ puntua: null, puntos: null });
    const reg = await token({ sub });
    expect((await (await rango(reg)).json<Vista>()).calibrando).toBe(0);
    for (const x of delReto) expect(await respuesta(sesion, x)).toEqual({ puntua: 0, puntos: null });
    expect(await semanasDe(sub)).toEqual([]);
  });

  it("el reto de un invitado fusionado pasa al historial de la cuenta (§18)", async () => {
    await sembrarReserva(8, 20, 64_000);
    const cuenta = await token();
    const hoy = fechaUtc(Date.now());
    const ayer = sumarDias(hoy, -1);
    const inv = await token({ proveedor: "anonymous" });
    const delInvitado = await jugarDiario(inv, ayer);
    const fusion = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
    expect(await fusion.json()).toEqual({ movidas: 5 });
    for (const x of delInvitado.setups) expect(await respuesta(delInvitado.sesion, x)).toEqual({ puntua: 0, puntos: null });
    await jugarDiario(cuenta, hoy);
    const historial = await (await pedir("GET", "/api/diarios", { token: cuenta })).json<{ fecha: string }[]>();
    expect(historial.map((f) => f.fecha)).toEqual([hoy, ayer]);
  });
});

describe("invitado", () => {
  // el invitado no hace exámenes (403 solo_registrados): lo suyo es Entrenar, el fondeo y el reto, que no puntúan
  it("no puntúa: lo de Entrenar se guarda ya en «no puntúa» (2026-12-07) y al pasar a registrado sigue sin puntuar", async () => {
    const filas = await setups("pun12", 11_100, 3);
    const sub = crypto.randomUUID();
    const inv = await token({ sub, proveedor: "anonymous" });
    const s = await nuevaSesion(inv, { tamano: 3, filtros: { activos: ["pun12"] } });
    for (const x of s.setups) {
      const r = await responder(inv, s.id, x, "entraria");
      expect(r.status).toBe(201);
      expect(await r.json()).not.toHaveProperty("puntuacion");
    }
    for (const x of s.setups) expect(await respuesta(s.id, x)).toEqual({ puntua: 0, puntos: null });
    const r403 = await rango(inv);
    expect(r403.status).toBe(403);
    expect(await r403.json()).toMatchObject({ codigo: "solo_registrados" });

    const reg = await token({ sub });
    expect((await (await rango(reg)).json<Vista>()).calibrando).toBe(0);
    for (const x of s.setups) expect(await respuesta(s.id, x)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(sub)).toBeNull();
    for (const f of filas) expect(await setupDe(f.id)).toEqual([]);   // sus respuestas no mueven los setups
  });

  it("lo fusionado no puntúa: sigue en Progreso, pero ni la puntuación, ni los setups, ni el % del mes lo cuentan (§18)", async () => {
    // dos invitados en la misma cuenta, como en la prueba de la auditoría del 2026-10-28 (§3.2): antes puntuaban los dos
    const filas = [...await setups("pun34", 13_600, 2), ...await setups("pun35", 13_700, 2)];
    const cuenta = await token();
    const idCuenta = decodificarSub(cuenta);
    for (const activo of ["pun34", "pun35"]) {
      const inv = await token({ proveedor: "anonymous" });
      const s = await nuevaSesion(inv, { tamano: 2, filtros: { activos: [activo] } });
      for (const x of s.setups) expect((await responder(inv, s.id, x, "entraria")).status).toBe(201);
      const fusion = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
      expect(await fusion.json()).toEqual({ movidas: 2 });
      for (const x of s.setups) expect(await respuesta(s.id, x)).toEqual({ puntua: 0, puntos: null });
    }
    expect((await (await rango(cuenta)).json<Vista>()).calibrando).toBe(0);
    expect(await puntuacionDe(idCuenta)).toBeNull();
    for (const f of filas) expect(await setupDe(f.id)).toEqual([]);
    expect(await aciertosDe(idCuenta)).toEqual([]);
    const progreso = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: cuenta })).json<{ decisiones: unknown[] }>();
    expect(progreso.decisiones).toHaveLength(4);
  });

  it("un setup que llegó en una fusión tampoco puntúa si un examen lo vuelve a sacar (§18)", async () => {
    const [f] = await setups("pun31", 13_300, 1);
    const cuenta = await token();
    const idCuenta = decodificarSub(cuenta);
    const inv = await token({ proveedor: "anonymous" });
    const delInvitado = await nuevaSesion(inv, { tamano: 1, filtros: { activos: ["pun31"] } });
    expect((await responder(inv, delInvitado.id, f.id, "no_entraria")).status).toBe(201);
    expect((await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } })).status).toBe(200);
    const e = await aMano(idCuenta, "examen", [{ setup: f.id, decision: "compra" }]);
    expect((await (await rango(cuenta)).json<Vista>()).calibrando).toBe(0);
    expect(await respuesta(e, f.id)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(idCuenta)).toBeNull();
  });
});

describe("% de aciertos del mes (spec del 2026-10-29, §4.4)", () => {
  it("un examen de nivel 2 suma sus respuestas buenas y sus decisiones (las que faltaban, falladas) al mes en que se puntúa", async () => {
    await setups("pun13", 11_200, 30, DIFICIL);
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevoExamen(t);
    // ganaba la compra (+1,17 R): «Compra» es la buena, y «Venta» y «No operar», fallos
    for (const [i, d] of ["compra", "venta", "no_operar", "compra"].entries()) expect((await responder(t, e.id, e.setups[i], d)).status).toBe(201);
    expect((await terminar(t, e.id)).status).toBe(200);
    const mes = periodoDe("mes", Date.now()).clave;
    expect(await aciertosDe(id)).toEqual([{ mes, buenas: 2, decisiones: 30, pct: 6.67 }]);   // 4 contestadas y 26 sin contestar

    // respondido hace 40 días y puntuado ahora (el «terminar» se perdió): cuenta en este mes
    const [g] = await setups("pun14", 11_300, 1);
    await aMano(id, "examen", [{ setup: g.id, decision: "compra" }], Date.now() - 40 * DIA_MS);
    await puntuarPendientes(env.DB, { id, anonimo: false }, Date.now());
    expect(await aciertosDe(id)).toEqual([{ mes, buenas: 3, decisiones: 31, pct: 9.68 }]);
    expect(await env.DB.prepare("SELECT gan_vistos, gan_cogidos, perd_vistos, perd_evitados FROM aciertos_mes WHERE usuario = ?").bind(id).first())
      .toEqual({ gan_vistos: 0, gan_cogidos: 0, perd_vistos: 0, perd_evitados: 0 });
  });
});

describe("inactividad", () => {
  it("con la última partida hace 10 días, la siguiente parte de un margen mayor que el guardado", async () => {
    const [a] = await setups("pun17", 11_600, 1);
    const [b] = await setups("pun18", 11_700, 1);
    const ahora = Date.now();
    const guardado: Glicko = { puntuacion: 1500, margen: 60, volatilidad: 0.06 };
    const jugar = async (f: { id: string }, ultima: number) => {
      const t = await token();
      const id = decodificarSub(t);
      await env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1500, 60, 0.06, 30, ?, ?)")
        .bind(id, iso(ultima), iso(ultima)).run();
      await aMano(id, "examen", [{ setup: f.id, decision: "compra" }]);
      expect((await rango(t)).status).toBe(200);
      return (await puntuacionDe(id))!;
    };
    const parado = await jugar(a, ahora - 10 * DIA_MS);
    const seguido = await jugar(b, ahora);
    expect(parado.margen).toBeGreaterThan(seguido.margen);
    expect(parado.margen).toBeGreaterThan(guardado.margen);
    const esperado = jugarPartida(envejecer(guardado, 10), setupInicial(2, "facil"), decision(a.id, "compra")).usuario;
    expect(parado.margen).toBeCloseTo(esperado.margen, 6);
    expect(parado.partidas).toBe(31);
  });
});

describe("GET /api/yo/rango", () => {
  it("al invitado le da 403 solo_registrados", async () => {
    const r = await rango(await token({ proveedor: "anonymous" }));
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
  });

  it("sin partidas: 1500, calibrando 0 y la gráfica vacía", async () => {
    const r = await rango(await token());
    expect(await r.json()).toMatchObject({ puntuacion: 1500, rango: "intermedio", division: 2, calibrando: 0, leyenda: false,
                                           siguiente: Math.ceil(rangoDe(1500).siguiente!), grafica: [], mejor: null, insignias: [] });
  });

  it("da la vista, lo que falta al siguiente corte y la gráfica con un punto por día", async () => {
    const filas = await setups("pun19", 11_800, 2);
    const t = await token();
    const id = decodificarSub(t);
    const hoy = fechaUtc(Date.now());
    const ayer = sumarDias(hoy, -1);
    await env.DB.prepare("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (?, ?, 1490.4)").bind(id, ayer).run();
    await aMano(id, "examen", filas.map((f) => ({ setup: f.id, decision: "compra" })));
    const r = await rango(t);
    expect(r.status).toBe(200);
    const p = Math.round((await puntuacionDe(id))!.puntuacion);
    const { siguiente, ...delRango } = rangoDe(p);
    // la gráfica es la de la temporada: el primer día de una, «ayer» ya es de la anterior
    const desde = new Date(periodoDe("temporada", Date.now()).inicio).toISOString().slice(0, 10);
    expect(await r.json()).toMatchObject({ puntuacion: p, ...delRango, calibrando: 2, leyenda: false, siguiente: Math.ceil(siguiente!),
                                           grafica: [{ fecha: ayer, puntuacion: 1490 }, { fecha: hoy, puntuacion: p }].filter((d) => d.fecha >= desde) });
  });
});

describe("contra pisarse (decisión 3 del plan)", () => {
  /** Un registrado con una respuesta de examen pendiente, de un examen ya cerrado. */
  async function pendiente(setup: string, d: string): Promise<{ id: string; sesion: string }> {
    const id = decodificarSub(await token());
    return { id, sesion: await aMano(id, "examen", [{ setup, decision: d }]) };
  }

  /** El D1 de las pruebas, que antes de cada uno de los `veces` primeros lotes que escriben en `tabla` deja pasar a `intrusa`. */
  function conIntrusa(tabla: string, intrusa: (vez: number) => Promise<unknown>, veces = 1): D1Database {
    const sqlDe = new WeakMap<object, string>();
    let vez = 0;
    const apuntar = (s: D1PreparedStatement, sql: string): D1PreparedStatement => {
      sqlDe.set(s, sql);
      const bind = s.bind.bind(s);
      s.bind = (...valores: unknown[]) => apuntar(bind(...valores), sql);
      return s;
    };
    return new Proxy(env.DB, {
      get(o, k) {
        if (k === "prepare") return (sql: string) => apuntar(o.prepare(sql), sql);
        if (k === "batch") {
          return async (sentencias: D1PreparedStatement[]) => {
            if (vez < veces && sentencias.some((s) => sqlDe.get(s)?.startsWith(`INSERT INTO ${tabla} (`))) await intrusa(vez++);
            return o.batch(sentencias);
          };
        }
        const v = Reflect.get(o, k, o);
        return typeof v === "function" ? v.bind(o) : v;
      },
    });
  }

  it("si otro mueve el setup entre leer y escribir, se relee y se repite; la del usuario se aplica", async () => {
    const [f] = await setups("pun20", 11_900, 1);
    const { id, sesion } = await pendiente(f.id, "compra");
    const otro: Glicko = { puntuacion: 1400, margen: 300, volatilidad: 0.06 };
    const db = conIntrusa("puntuaciones_setups", () => env.DB.prepare(
      "INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas) VALUES (?, 2, 1400, 300, 0.06, 1)",
    ).bind(f.id).run());
    const { porSetup, cambio } = await puntuarPendientes(db, { id, anonimo: false }, Date.now());
    const d = decision(f.id, "compra");
    const usuario = jugarPartida(INICIAL, setupInicial(2, "facil"), d).usuario;   // jugó contra el setup que leyó
    const setup = jugarPartida(INICIAL, otro, d).setup;                         // el setup, repetido sobre el releído
    expect(porSetup).toEqual(new Map([[f.id, Math.round(usuario.puntuacion) - 1500]]));
    expect(cambio?.despues.calibrando).toBe(1);
    expect((await puntuacionDe(id))!.puntuacion).toBeCloseTo(usuario.puntuacion, 6);
    const [st] = await setupDe(f.id);
    expect(st.partidas).toBe(2);
    expect(st.puntuacion).toBeCloseTo(setup.puntuacion, 6);
    expect((await respuesta(sesion, f.id))!.puntua).toBe(1);
  });

  it("si vuelve a chocar, se salta la del setup y la del usuario sigue aplicada", async () => {
    const [f] = await setups("pun21", 12_000, 1);
    const { id, sesion } = await pendiente(f.id, "compra");
    const db = conIntrusa("puntuaciones_setups", (vez) => env.DB.prepare(vez === 0
      ? "INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas) VALUES (?, 2, 1400, 300, 0.06, 1)"
      : "UPDATE puntuaciones_setups SET puntuacion = 1390, partidas = 2 WHERE setup = ?").bind(f.id).run(), 2);
    const { porSetup } = await puntuarPendientes(db, { id, anonimo: false }, Date.now());
    expect(porSetup.has(f.id)).toBe(true);
    expect(await setupDe(f.id)).toEqual([{ nivel: 2, puntuacion: 1390, margen: 300, partidas: 2 }]);
    expect((await puntuacionDe(id))?.partidas).toBe(1);
    expect((await respuesta(sesion, f.id))!.puntua).toBe(1);
  });

  it("si otra petición del mismo usuario se adelanta, no se aplica nada del lote y se repite entero con lo releído", async () => {
    const [f] = await setups("pun22", 12_100, 1);
    const { id, sesion } = await pendiente(f.id, "compra");
    const db = conIntrusa("puntuaciones", () => env.DB.prepare(
      "INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1600, 120, 0.06, 7, ?, ?)",
    ).bind(id, iso(Date.now()), iso(Date.now())).run());
    const { cambio } = await puntuarPendientes(db, { id, anonimo: false }, Date.now());
    expect(cambio).toMatchObject({ antes: { puntuacion: 1600, calibrando: 7 }, despues: { calibrando: 8 } });
    const esperado = jugarPartida({ puntuacion: 1600, margen: 120, volatilidad: 0.06 }, setupInicial(2, "facil"), decision(f.id, "compra"));
    expect((await puntuacionDe(id))!.puntuacion).toBeCloseTo(esperado.usuario.puntuacion, 6);
    expect(await setupDe(f.id)).toMatchObject([{ partidas: 1 }]);   // el primer lote no movió el setup
    expect((await respuesta(sesion, f.id))!.puntua).toBe(1);
  });

  it("la guarda reconoce al que escribe: otra petición que dejó los mismos valores con otro instante no le vale", async () => {
    const [f] = await setups("pun29", 12_900, 1);
    const { id, sesion } = await pendiente(f.id, "compra");
    const ahora = Date.UTC(2026, 9, 26, 12);
    const d = decision(f.id, "compra");
    const igual = jugarPartida(INICIAL, setupInicial(2, "facil"), d).usuario;   // lo mismo que va a escribir este lote
    const db = conIntrusa("puntuaciones", () => env.DB.prepare(
      "INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, ?, ?, ?, 1, ?, ?)",
    ).bind(id, igual.puntuacion, igual.margen, igual.volatilidad, iso(ahora - 5000), iso(ahora - 5000)).run());
    const { cambio } = await puntuarPendientes(db, { id, anonimo: false }, ahora);
    // el primer lote no se aplica (ni la respuesta queda marcada sin su partida); el segundo juega encima de lo releído
    expect(cambio).toMatchObject({ antes: { calibrando: 1 }, despues: { calibrando: 2 } });
    const u = (await puntuacionDe(id))!;
    expect(u.partidas).toBe(2);
    expect(u.puntuacion).toBeCloseTo(jugarPartida(igual, setupInicial(2, "facil"), d).usuario.puntuacion, 6);
    expect(await respuesta(sesion, f.id)).toMatchObject({ puntua: 1 });
  });

  it("el invitado no puntúa ni lee nada", async () => {
    const [f] = await setups("pun23", 12_200, 1);
    const { id, sesion } = await pendiente(f.id, "compra");
    expect(await puntuarPendientes(env.DB, { id, anonimo: true }, Date.now())).toEqual({ porSetup: new Map(), cambio: null });
    expect(await respuesta(sesion, f.id)).toEqual({ puntua: null, puntos: null });
  });
});

describe("tope de consultas de D1 (cada sentencia de un lote cuenta como una)", () => {
  const insertarRespuesta = (usuario: string, sesion: string, setup: string, nivel: number, decision: string, instante: number) => env.DB.prepare(
    "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, ?, ?, 1.2, -1, ?)",
  ).bind(usuario, sesion, setup, nivel, decision, iso(instante));

  it("«terminar» con 50 respuestas pendientes: las 30 del examen y 20 de otro cerrado cuyo «terminar» se perdió", async () => {
    const filas = Array.from({ length: 50 }, (_, i) => fila(13_000 + i, { activo: "pun27", ...DIFICIL }));
    await sembrarFilas(filas);
    const t = await token();
    const id = decodificarSub(t);
    const antes = Date.now() - 600_000;   // puestas a mano: 50 seguidas pasarían del límite de 30 por minuto
    await aMano(id, "examen", filas.slice(0, 20).map((f) => ({ setup: f.id, decision: "compra" })), antes - 60_000);
    const e = await nuevoExamen(t);   // los otros 30: esos 20 ya los ha visto
    await env.DB.batch(e.setups.map((x, i) => insertarRespuesta(id, e.id, x, 2, i % 3 ? "compra" : "no_operar", antes + i * 1000)));
    const { db, consultas } = contarConsultas();
    const r = await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t, entorno: { DB: db } });
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ puntos: Record<string, number>; puntuacion: Cambio | null; respondidas: number }>();
    expect(cuerpo.respondidas).toBe(30);
    expect(Object.keys(cuerpo.puntos)).toHaveLength(30);
    expect(cuerpo.puntuacion).toMatchObject({ antes: { calibrando: 0 }, despues: { calibrando: null } });   // las 50 en esta llamada
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ? AND puntua = 1").bind(id).first()).toEqual({ n: 50 });
  });

  it("«Tu rango» con las 60 que dejó un invitado al registrarse (30 de un examen, 20 de entrenamiento y 2 retos diarios)", async () => {
    await sembrarFilas(Array.from({ length: 60 }, (_, i) => fila(13_100 + i, { activo: "pun28" })));
    const sub = crypto.randomUUID();
    await token({ sub, proveedor: "anonymous" });
    const [delExamen, entrenar] = [crypto.randomUUID(), crypto.randomUUID()];
    const ahora = Date.now();
    const hoy = fechaUtc(ahora);
    const fechas = [sumarDias(hoy, -2), sumarDias(hoy, -1)];
    const diarios = fechas.map(() => crypto.randomUUID());
    const sesion = (id: string, tipo: string, nivel: number, estado: string, filtros: unknown) => env.DB.prepare(
      "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, ?, ?, ?, ?, 5, ?)",
    ).bind(id, sub, tipo, nivel, JSON.stringify(filtros), iso(ahora - 3_600_000), estado);
    const ids = Array.from({ length: 60 }, (_, i) => idPrueba(13_100 + i));
    await env.DB.batch([
      sesion(delExamen, "examen", 2, "terminada", {}),
      sesion(entrenar, "entrenamiento", 1, "en_curso", {}),
      ...diarios.map((d, i) => sesion(d, "diario", 1, "terminada", { fecha: fechas[i] })),
      ...diarios.map((d, i) => env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, ?, ?, ?)")
        .bind(sub, fechas[i], d, iso(ahora - 3_000_000))),
      ...ids.slice(0, 30).map((x, i) => insertarRespuesta(sub, delExamen, x, 2, "compra", ahora - 3_000_000 + i * 1000)),
      ...ids.slice(30, 50).map((x, i) => insertarRespuesta(sub, entrenar, x, 1, "entraria", ahora - 2_500_000 + i * 1000)),
      ...ids.slice(50).map((x, i) => insertarRespuesta(sub, diarios[Math.floor(i / 5)], x, 1, "entraria", ahora - 2_000_000 + i * 1000)),
    ]);
    const reg = await token({ sub });   // ya registrado: la siguiente petición cambia «anonimo» y lo puntúa todo
    const { db, consultas } = contarConsultas();
    const r = await pedir("GET", "/api/yo/rango", { token: reg, entorno: { DB: db } });
    expect(r.status).toBe(200);
    expect((await r.json<Vista>()).calibrando).toBeNull();
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
    const cuantas = (puntua: number) => env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ? AND puntua = ?").bind(sub, puntua).first();
    expect(await cuantas(1)).toEqual({ n: 30 });
    expect(await cuantas(0)).toEqual({ n: 30 });
    expect(await semanasDe(sub)).toEqual([]);
  });
});
