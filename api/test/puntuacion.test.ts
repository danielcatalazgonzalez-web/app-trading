import {
  type DecisionRevelada, type Glicko, MARGEN_INICIAL, PUNTUACION_INICIAL, VOLATILIDAD_INICIAL, envejecer, fechaUtc, jugarPartida, periodoDe,
  rangoDe, semanaDeFecha, setupInicial, sumarDias,
} from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { puntuarPendientes, recalcularSemanasDiario } from "../src/puntuacion";
import {
  decodificarSub, fila, idPrueba, nuevaSesion, pedir, responder, sembrarCompletos, sembrarFilas, sembrarMes, sembrarReserva, token,
  vaciarTablasRangos,
} from "./ayudas";

// El almacenamiento dura todo el fichero: cada prueba usa usuarios nuevos y setups de un activo propio («punNN»).
beforeEach(vaciarTablasRangos);

interface Vista { puntuacion: number; rango: string; division: number; calibrando: number | null; leyenda: boolean }
interface Cambio { cambio: number; antes: Vista; despues: Vista }

const DIA_MS = 86_400_000;
const INICIAL: Glicko = { puntuacion: PUNTUACION_INICIAL, margen: MARGEN_INICIAL, volatilidad: VOLATILIDAD_INICIAL };

/** La decisión como la juega la API: los setups de prueba son fáciles y dan +1,17 R a la compra y −1,03 R a la venta. */
const decision = (setup: string, d: string, direccion: "compra" | "venta" = "compra"): DecisionRevelada => ({
  setup, nivel: 1, decision: d, direccion, rCompra: 1.17, rVenta: -1.03,
  categorias: { activo: "", estrategia: "", tendencia: "", volatilidad: "", sesion: "", dificultad: "facil" },
});

/** `n` setups de un activo propio, con sus ficheros: así una sesión con ese filtro saca justo esos. */
async function setups(activo: string, base: number, n: number, cambios: Parameters<typeof fila>[1] = {}) {
  const filas = Array.from({ length: n }, (_, i) => fila(base + i, { activo, ...cambios }));
  await sembrarCompletos(filas);
  return filas;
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
  env.DB.prepare("SELECT mes, gan_vistos, gan_cogidos, perd_vistos, perd_evitados, decisiones, pct FROM aciertos_mes WHERE usuario = ?")
    .bind(usuario).all().then((r) => r.results);
const rango = (t: string) => pedir("GET", "/api/yo/rango", { token: t });
const terminar = (t: string, sesion: string) => pedir("POST", `/api/sesiones/${sesion}/terminar`, { token: t });

describe("entrenamiento", () => {
  it("la primera respuesta de un registrado puntúa: parte de 1500, calibrando 1, y guarda el usuario, el setup y la respuesta", async () => {
    const [f] = await setups("pun01", 10_000, 1);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["pun01"] } });
    const r = await responder(t, s.id, f.id, "entraria");
    expect(r.status).toBe(201);
    const { puntuacion, direccion } = await r.json<{ puntuacion: Cambio; direccion: string }>();
    expect(direccion).toBe("compra");
    const esperado = jugarPartida(INICIAL, setupInicial(1, "facil"), decision(f.id, "entraria"));
    const nueva = Math.round(esperado.usuario.puntuacion);
    expect(puntuacion.antes).toEqual({ puntuacion: 1500, rango: "intermedio", division: 2, calibrando: 0, leyenda: false });
    const { siguiente: _, ...delRango } = rangoDe(nueva);
    expect(puntuacion.despues).toEqual({ puntuacion: nueva, ...delRango, calibrando: 1, leyenda: false });
    expect(puntuacion.cambio).toBe(nueva - 1500);
    expect(puntuacion.cambio).toBeGreaterThan(0);   // la estrategia ganó y entró: acierto

    const u = await puntuacionDe(decodificarSub(t));
    expect(u?.partidas).toBe(1);
    expect(u!.puntuacion).toBeCloseTo(esperado.usuario.puntuacion, 6);
    expect(u!.margen).toBeCloseTo(esperado.usuario.margen, 6);
    const [st, ...otros] = await setupDe(f.id);
    expect(otros).toEqual([]);
    expect(st).toMatchObject({ nivel: 1, partidas: 1 });
    expect(st.puntuacion).toBeCloseTo(esperado.setup.puntuacion, 6);
    expect(await respuesta(s.id, f.id)).toEqual({ puntua: 1, puntos: puntuacion.cambio });
  });

  it("con 20 respuestas puntuadas termina la calibración: «calibrando» va de 1 a 19 y luego es null", async () => {
    await setups("pun02", 10_100, 20);
    const t = await token();
    const s = await nuevaSesion(t, { tamano: 20, filtros: { activos: ["pun02"] } });
    expect(s.setups).toHaveLength(20);
    const calibrando: (number | null)[] = [];
    for (const x of s.setups) {
      const r = await responder(t, s.id, x, "dudo");
      calibrando.push((await r.json<{ puntuacion: Cambio }>()).puntuacion.despues.calibrando);
    }
    expect(calibrando).toEqual([...Array.from({ length: 19 }, (_, i) => i + 1), null]);
  });
});

describe("una vez por setup (Review Focus 1)", () => {
  it("el mismo setup en otra sesión deja puntua = 0, no cambia nada y no suma al mes", async () => {
    const [f] = await setups("pun03", 10_200, 1);
    const t = await token();
    const id = decodificarSub(t);
    const a = await nuevaSesion(t, { filtros: { activos: ["pun03"] } });
    expect((await responder(t, a.id, f.id, "entraria")).status).toBe(201);
    const [usuario, setup, mes] = [await puntuacionDe(id), await setupDe(f.id), await aciertosDe(id)];
    expect(mes).toMatchObject([{ gan_vistos: 1, gan_cogidos: 1, decisiones: 1 }]);
    const b = await nuevaSesion(t, { filtros: { activos: ["pun03"] } });
    expect(b.setups).toEqual([f.id]);
    const r = await responder(t, b.id, f.id, "no_entraria");
    expect(r.status).toBe(201);
    expect(await r.json()).not.toHaveProperty("puntuacion");
    expect(await respuesta(b.id, f.id)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(id)).toEqual(usuario);
    expect(await setupDe(f.id)).toEqual(setup);
    expect(await aciertosDe(id)).toEqual(mes);
  });

  it("en otro modo tampoco: el setup ya puntuado en el reto de fondeo no puntúa en el entrenamiento", async () => {
    await sembrarMes({ activo: "pun04", base: 10_300, n: 30 });
    const t = await token();
    const id = decodificarSub(t);
    const reto = await (await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["pun04"] } }))
      .json<{ id: string; setupActual: string }>();
    const x = reto.setupActual;
    const rf = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: reto.id, setup: x, decision: "entraria", riesgo: 1 } });
    expect(await rf.json()).toMatchObject({ puntuacion: { despues: { calibrando: 1 } } });
    expect((await pedir("POST", `/api/fondeo/${reto.id}/abandonar`, { token: t })).status).toBe(200);   // sus setups dejan de estar abiertos
    const usuario = await puntuacionDe(id);
    const s = await nuevaSesion(t, { tamano: 30, filtros: { activos: ["pun04"] } });
    expect(s.setups).toContain(x);   // los vistos van al final, pero caben
    const r = await responder(t, s.id, x, "no_entraria");
    expect(r.status).toBe(201);
    expect(await r.json()).not.toHaveProperty("puntuacion");
    expect(await respuesta(s.id, x)).toEqual({ puntua: 0, puntos: null });
    expect(await puntuacionDe(id)).toEqual(usuario);
    expect(await aciertosDe(id)).toEqual([]);   // ni suma al mes
  });

  it("el 409 «respondido» del reto de fondeo lleva los puntos guardados y ninguna puntuación nueva", async () => {
    await sembrarMes({ activo: "pun24", base: 12_300, n: 30 });
    const t = await token();
    const reto = await (await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["pun24"] } }))
      .json<{ id: string; setupActual: string }>();
    const cuerpo = { sesion: reto.id, setup: reto.setupActual, decision: "entraria", riesgo: 1 };
    const primera = await (await pedir("POST", "/api/respuestas", { token: t, cuerpo })).json<{ puntuacion: Cambio }>();
    const otra = await pedir("POST", "/api/respuestas", { token: t, cuerpo });
    expect(otra.status).toBe(409);
    const repetida = await otra.json();
    expect(repetida).toMatchObject({ codigo: "respondido", puntos: primera.puntuacion.cambio });
    expect(repetida).not.toHaveProperty("puntuacion");
    const resultado = await (await pedir("GET", `/api/sesiones/${reto.id}/setups/${reto.setupActual}/resultado`, { token: t })).json();
    expect(resultado.puntos).toBe(primera.puntuacion.cambio);
  });

  it("repetir el POST devuelve 409 con los puntos guardados y ninguna puntuación nueva", async () => {
    const [f] = await setups("pun05", 10_400, 1);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["pun05"] } });
    const primera = await (await responder(t, s.id, f.id, "entraria")).json<{ puntuacion: Cambio }>();
    const usuario = await puntuacionDe(decodificarSub(t));
    const otra = await responder(t, s.id, f.id, "entraria");
    expect(otra.status).toBe(409);
    const cuerpo = await otra.json();
    expect(cuerpo).toMatchObject({ codigo: "respondido", decision: "entraria", puntos: primera.puntuacion.cambio });
    expect(cuerpo).not.toHaveProperty("puntuacion");
    expect(await puntuacionDe(decodificarSub(t))).toEqual(usuario);
  });
});

describe("examen", () => {
  it("las respuestas no puntúan hasta cerrarlo; «terminar» las puntúa en orden y devuelve los puntos por setup", async () => {
    await setups("pun06", 10_500, 40);
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30, filtros: { activos: ["pun06"] } });
    const decisiones = ["entraria", "no_entraria", "dudo", "entraria"];
    for (const [i, d] of decisiones.entries()) expect((await responder(t, e.id, e.setups[i], d)).status).toBe(201);
    const respondidos = e.setups.slice(0, decisiones.length);
    expect((await rango(t)).status).toBe(200);   // ni «Tu rango» las puntúa con el examen abierto
    for (const x of respondidos) expect(await respuesta(e.id, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();

    const r = await terminar(t, e.id);
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ puntos: Record<string, number>; puntuacion: Cambio; respondidas: number }>();
    // cada una es su propia partida, en el orden en que se respondió: el orden cambia el resultado
    let u = INICIAL;
    const esperados: Record<string, number> = {};
    for (const [i, d] of decisiones.entries()) {
      const p = jugarPartida(u, setupInicial(1, "facil"), decision(respondidos[i], d));
      esperados[respondidos[i]] = Math.round(p.usuario.puntuacion) - Math.round(u.puntuacion);
      u = p.usuario;
    }
    expect(cuerpo.respondidas).toBe(4);
    expect(cuerpo.puntos).toEqual(esperados);
    expect(cuerpo.puntuacion).toMatchObject({ cambio: Math.round(u.puntuacion) - 1500, antes: { puntuacion: 1500, calibrando: 0 },
                                              despues: { puntuacion: Math.round(u.puntuacion), calibrando: 4 } });
    expect((await puntuacionDe(id))!.puntuacion).toBeCloseTo(u.puntuacion, 6);
    for (const x of respondidos) expect(await respuesta(e.id, x)).toEqual({ puntua: 1, puntos: esperados[x] });

    const revision = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
    expect(revision.puntos).toEqual(esperados);
    expect(revision).not.toHaveProperty("puntuacion");
    const otra = await (await terminar(t, e.id)).json();   // idempotente: nada nuevo que puntuar
    expect(otra).toMatchObject({ puntos: esperados, puntuacion: null });
    const resultado = await (await pedir("GET", `/api/sesiones/${e.id}/setups/${respondidos[0]}/resultado`, { token: t })).json();
    expect(resultado.puntos).toBe(esperados[respondidos[0]]);
  });

  it("al responder el último, el examen se cierra solo pero no puntúa: lo puntúa «terminar», con el cambio y todos los puntos", async () => {
    await setups("pun07", 10_600, 30);
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30, filtros: { activos: ["pun07"] } });
    for (const x of e.setups) expect((await responder(t, e.id, x, "dudo")).status).toBe(201);
    expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);   // se cerró solo
    for (const x of e.setups) expect(await respuesta(e.id, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();

    const cuerpo = await (await terminar(t, e.id)).json<{ puntos: Record<string, number>; puntuacion: Cambio | null }>();
    expect(Object.keys(cuerpo.puntos).sort()).toEqual([...e.setups].sort());
    const final = Math.round((await puntuacionDe(id))!.puntuacion);
    expect(cuerpo.puntuacion).toEqual({ cambio: final - 1500, antes: expect.objectContaining({ puntuacion: 1500, calibrando: 0 }),
                                        despues: expect.objectContaining({ puntuacion: final, calibrando: null }) });
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBe(1);
  });

  it("si se pierde la respuesta de «terminar», la revisión puntúa antes y sale con todos los puntos", async () => {
    await setups("pun26", 12_500, 30);
    const t = await token();
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30, filtros: { activos: ["pun26"] } });
    for (const x of e.setups) expect((await responder(t, e.id, x, "no_entraria")).status).toBe(201);   // se cierra solo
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
    await setups("pun25", 12_400, 30);
    const t = await token();
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30, filtros: { activos: ["pun25"] } });
    for (const x of e.setups) expect((await responder(t, e.id, x, "entraria")).status).toBe(201);
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBeNull();
    expect((await (await rango(t)).json<Vista>()).calibrando).toBeNull();   // 30 partidas: calibración terminada
    for (const x of e.setups) expect((await respuesta(e.id, x))!.puntua).toBe(1);
  });

  it("registrarse con un examen a medias: siguen pendientes tras «Tu rango» y puntúan al cerrarlo (Review Focus 2)", async () => {
    await setups("pun08", 10_700, 2);    // lo jugado como invitado
    await setups("pun09", 10_800, 40);   // el examen
    const sub = crypto.randomUUID();
    const inv = await token({ sub, proveedor: "anonymous" });
    const s = await nuevaSesion(inv, { tamano: 2, filtros: { activos: ["pun08"] } });
    for (const x of s.setups) expect((await responder(inv, s.id, x, "entraria")).status).toBe(201);
    const reg = await token({ sub });   // vincula Google: la cuenta pasa a registrada en su siguiente petición
    const e = await nuevaSesion(reg, { tipo: "examen", tamano: 30, filtros: { activos: ["pun09"] } });
    const delExamen = e.setups.slice(0, 2);
    for (const x of delExamen) expect((await responder(reg, e.id, x, "no_entraria")).status).toBe(201);

    const vista = await (await rango(reg)).json<Vista>();
    expect(vista.calibrando).toBe(2);
    for (const x of s.setups) expect((await respuesta(s.id, x))!.puntua).toBe(1);
    for (const x of delExamen) expect(await respuesta(e.id, x)).toEqual({ puntua: null, puntos: null });

    const fin = await (await terminar(reg, e.id)).json<{ puntos: Record<string, number>; puntuacion: Cambio }>();
    expect(Object.keys(fin.puntos).sort()).toEqual([...delExamen].sort());
    expect(fin.puntuacion).toMatchObject({ antes: { calibrando: 2 }, despues: { calibrando: 4 } });
    for (const x of delExamen) expect((await respuesta(e.id, x))!.puntua).toBe(1);
  });
});

describe("reto diario", () => {
  beforeEach(async () => {
    await env.DB.batch(["retos_diarios_setups", "retos_diarios", "reserva_diario", "diarios_jugados"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  });

  it("nada puntúa hasta la 5.ª; con ella puntúan las 5 y la semana del reto suma su R", async () => {
    await sembrarReserva(8, 20, 60_000);
    const t = await token();
    const id = decodificarSub(t);
    const hoy = fechaUtc(Date.now());
    const { sesion, setups: delReto } = await (await pedir("POST", "/api/diario", { token: t, cuerpo: { fecha: hoy } }))
      .json<{ sesion: string; setups: string[] }>();
    const decisiones = ["entraria", "entraria", "no_entraria", "entraria", "dudo"];   // la estrategia gana en todos: +1,2 R
    for (const [i, x] of delReto.slice(0, 4).entries()) {
      const r = await responder(t, sesion, x, decisiones[i]);
      expect(await r.json()).toEqual({ ok: true });
    }
    for (const x of delReto.slice(0, 4)) expect(await respuesta(sesion, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(id)).toBeNull();

    const quinta = await responder(t, sesion, delReto[4], decisiones[4]);
    expect(quinta.status).toBe(201);
    expect(await quinta.json()).toMatchObject({ ok: true, completado: true,
                                                puntuacion: { antes: { puntuacion: 1500, calibrando: 0 }, despues: { calibrando: 5 } } });
    for (const x of delReto) expect((await respuesta(sesion, x))!.puntua).toBe(1);
    const { results } = await env.DB.prepare("SELECT semana, r_total, retos FROM diario_semanas WHERE usuario = ?").bind(id)
      .all<{ semana: string; r_total: number; retos: number }>();
    expect(results).toEqual([{ semana: semanaDeFecha(hoy), r_total: expect.closeTo(3.6, 9), retos: 1 }]);
    expect(await aciertosDe(id)).toEqual([]);   // el reto diario no suma al % del mes

    const resultado = await (await pedir("GET", `/api/sesiones/${sesion}/setups/${delReto[0]}/resultado`, { token: t })).json();
    expect(resultado.puntos).toBe((await respuesta(sesion, delReto[0]))!.puntos);
  });

  /** Empieza el reto de esa fecha y responde sus 5 setups con las decisiones dadas. */
  async function jugarDiario(t: string, fecha: string, decisiones: string[]): Promise<{ sesion: string; setups: string[] }> {
    const reto = await (await pedir("POST", "/api/diario", { token: t, cuerpo: { fecha } })).json<{ sesion: string; setups: string[] }>();
    for (const [i, x] of reto.setups.entries()) expect((await responder(t, reto.sesion, x, decisiones[i])).status).toBe(201);
    return reto;
  }
  const semanaDe = (usuario: string) => env.DB.prepare("SELECT semana, r_total, retos, alcanzado FROM diario_semanas WHERE usuario = ?")
    .bind(usuario).all<{ semana: string; r_total: number; retos: number; alcanzado: string }>().then((r) => r.results);

  it("dos retos de la misma semana suman; rehacer la semana no la dobla ni cambia «alcanzado»", async () => {
    await sembrarReserva(8, 20, 62_000);
    const t = await token();
    const id = decodificarSub(t);
    const hoy = fechaUtc(Date.now());
    const [d1, d2] = semanaDeFecha(sumarDias(hoy, 1)) === semanaDeFecha(hoy) ? [hoy, sumarDias(hoy, 1)] : [sumarDias(hoy, -1), hoy];
    await jugarDiario(t, d1, Array(5).fill("entraria"));                                         // 5 × 1,2 R
    await jugarDiario(t, d2, ["entraria", "no_entraria", "entraria", "dudo", "no_entraria"]);   // 2 × 1,2 R
    const [fila1, ...otras] = await semanaDe(id);
    expect(otras).toEqual([]);
    expect(fila1).toMatchObject({ semana: semanaDeFecha(d1), r_total: 8.4, retos: 2 });
    await recalcularSemanasDiario(env.DB, id, [d1, d2], Date.now() + 60_000);
    await puntuarPendientes(env.DB, { id, anonimo: false }, Date.now() + 120_000, { diarios: [d2] });
    expect(await semanaDe(id)).toEqual([fila1]);
  });

  it("el invitado que completa el reto y se registra: su semana aparece en la siguiente llamada que puntúa", async () => {
    await sembrarReserva(8, 20, 63_000);
    const sub = crypto.randomUUID();
    const inv = await token({ sub, proveedor: "anonymous" });
    const hoy = fechaUtc(Date.now());
    const { sesion, setups: delReto } = await jugarDiario(inv, hoy, ["entraria", "entraria", "dudo", "no_entraria", "entraria"]);
    expect(await semanaDe(sub)).toEqual([]);
    const reg = await token({ sub });
    expect((await (await rango(reg)).json<Vista>()).calibrando).toBe(5);
    for (const x of delReto) expect((await respuesta(sesion, x))!.puntua).toBe(1);
    expect(await semanaDe(sub)).toMatchObject([{ semana: semanaDeFecha(hoy), r_total: 3.6, retos: 1 }]);
  });

  it("el reto de un invitado fusionado pasa al historial de la cuenta, pero no suma a su semana (§18)", async () => {
    await sembrarReserva(8, 20, 64_000);
    const cuenta = await token();
    const idCuenta = decodificarSub(cuenta);
    const hoy = fechaUtc(Date.now());
    const [d1, d2] = semanaDeFecha(sumarDias(hoy, 1)) === semanaDeFecha(hoy) ? [hoy, sumarDias(hoy, 1)] : [sumarDias(hoy, -1), hoy];
    const inv = await token({ proveedor: "anonymous" });
    const delInvitado = await jugarDiario(inv, d1, Array(5).fill("entraria"));                     // 5 × 1,2 R
    const fusion = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
    expect(await fusion.json()).toEqual({ movidas: 5 });
    for (const x of delInvitado.setups) expect(await respuesta(delInvitado.sesion, x)).toEqual({ puntua: 0, puntos: null });
    await jugarDiario(cuenta, d2, ["entraria", "no_entraria", "entraria", "dudo", "no_entraria"]);   // 2 × 1,2 R: rehace la semana
    expect(await semanaDe(idCuenta)).toMatchObject([{ semana: semanaDeFecha(d2), r_total: 2.4, retos: 1 }]);
    const historial = await (await pedir("GET", "/api/diarios", { token: cuenta })).json<{ fecha: string }[]>();
    expect(historial.map((f) => f.fecha)).toEqual([d2, d1]);
  });

  it("el invitado completa el reto sin puntuar ni sumar a su semana", async () => {
    await sembrarReserva(8, 20, 61_000);
    const t = await token({ proveedor: "anonymous" });
    const id = decodificarSub(t);
    const { sesion, setups: delReto } = await (await pedir("POST", "/api/diario", { token: t, cuerpo: { fecha: fechaUtc(Date.now()) } }))
      .json<{ sesion: string; setups: string[] }>();
    let ultima: unknown = null;
    for (const x of delReto) ultima = await (await responder(t, sesion, x, "entraria")).json();
    expect(ultima).toEqual({ ok: true, completado: true });
    for (const x of delReto) expect(await respuesta(sesion, x)).toEqual({ puntua: null, puntos: null });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM diario_semanas WHERE usuario = ?").bind(id).first()).toEqual({ n: 0 });
  });
});

describe("invitado", () => {
  it("no puntúa; al pasar a registrado, «Tu rango» puntúa lo pendiente en orden", async () => {
    const filas = await setups("pun10", 10_900, 3);
    const sub = crypto.randomUUID();
    const inv = await token({ sub, proveedor: "anonymous" });
    const s = await nuevaSesion(inv, { tamano: 3, filtros: { activos: ["pun10"] } });
    for (const x of s.setups) {
      const r = await responder(inv, s.id, x, "entraria");
      expect(r.status).toBe(201);
      expect(await r.json()).not.toHaveProperty("puntuacion");
    }
    for (const x of s.setups) expect(await respuesta(s.id, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(sub)).toBeNull();
    for (const f of filas) expect(await setupDe(f.id)).toEqual([]);   // sus respuestas no mueven los setups
    const r403 = await rango(inv);
    expect(r403.status).toBe(403);
    expect(await r403.json()).toMatchObject({ codigo: "solo_registrados" });

    const reg = await token({ sub });
    const vista = await (await rango(reg)).json<Vista>();
    expect(vista.calibrando).toBe(3);
    for (const x of s.setups) expect((await respuesta(s.id, x))!.puntua).toBe(1);
    expect((await puntuacionDe(sub))?.partidas).toBe(3);
  });

  it("lo fusionado no puntúa: sigue en Progreso, pero ni la puntuación, ni los setups, ni el % del mes lo cuentan (§18)", async () => {
    // dos invitados en la misma cuenta, como en la prueba de la auditoría del 2026-10-28 (§3.2): antes puntuaban los dos
    const filas = [...await setups("pun11", 11_000, 2), ...await setups("pun30", 13_200, 2)];
    const cuenta = await token();
    const idCuenta = decodificarSub(cuenta);
    for (const activo of ["pun11", "pun30"]) {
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
});

describe("% de aciertos del mes", () => {
  it("suman las de entrenamiento de nivel 1 que puntúan, sin «Dudo»; el examen y el fondeo no suman", async () => {
    const [gana] = await setups("pun12", 11_100, 1);
    const [pierde] = await setups("pun13", 11_200, 1, { direccion: "venta" });   // la venta da −1,03 R: perdedor
    const [duda] = await setups("pun14", 11_300, 1);
    const t = await token();
    const id = decodificarSub(t);
    for (const [f, d] of [[gana, "entraria"], [pierde, "no_entraria"], [duda, "dudo"]] as const) {
      const s = await nuevaSesion(t, { filtros: { activos: [f.activo] } });
      expect((await responder(t, s.id, f.id, d)).status).toBe(201);
    }
    const esperado = [{ mes: periodoDe("mes", Date.now()).clave, gan_vistos: 1, gan_cogidos: 1, perd_vistos: 1, perd_evitados: 1,
                        decisiones: 2, pct: 100 }];
    expect(await aciertosDe(id)).toEqual(esperado);

    await setups("pun15", 11_400, 30);
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 30, filtros: { activos: ["pun15"] } });
    await responder(t, e.id, e.setups[0], "entraria");
    expect((await terminar(t, e.id)).status).toBe(200);
    expect((await respuesta(e.id, e.setups[0]))!.puntua).toBe(1);

    await sembrarMes({ activo: "pun16", base: 11_500, n: 30 });
    const reto = await (await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["pun16"] } }))
      .json<{ id: string; setupActual: string }>();
    const rf = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: reto.id, setup: reto.setupActual, decision: "entraria", riesgo: 1 } });
    expect(rf.status).toBe(201);
    expect(await rf.json()).toMatchObject({ puntuacion: { antes: { calibrando: 4 }, despues: { calibrando: 5 } } });
    expect(await aciertosDe(id)).toEqual(esperado);
  });
});

describe("inactividad", () => {
  it("con la última partida hace 10 días, la siguiente parte de un margen mayor que el guardado", async () => {
    const [a] = await setups("pun17", 11_600, 1);
    const [b] = await setups("pun18", 11_700, 1);
    const ahora = Date.now();
    const guardado: Glicko = { puntuacion: 1500, margen: 60, volatilidad: 0.06 };
    const jugar = async (f: { id: string; activo: string }, ultima: number) => {
      const t = await token();
      const id = decodificarSub(t);
      const cuando = new Date(ultima).toISOString();
      await env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1500, 60, 0.06, 30, ?, ?)")
        .bind(id, cuando, cuando).run();
      const s = await nuevaSesion(t, { filtros: { activos: [f.activo] } });
      expect((await responder(t, s.id, f.id, "entraria")).status).toBe(201);
      return (await puntuacionDe(id))!;
    };
    const parado = await jugar(a, ahora - 10 * DIA_MS);
    const seguido = await jugar(b, ahora);
    expect(parado.margen).toBeGreaterThan(seguido.margen);
    expect(parado.margen).toBeGreaterThan(guardado.margen);
    const esperado = jugarPartida(envejecer(guardado, 10), setupInicial(1, "facil"), decision(a.id, "entraria")).usuario;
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
    expect(await r.json()).toEqual({ puntuacion: 1500, rango: "intermedio", division: 2, calibrando: 0, leyenda: false,
                                     siguiente: Math.ceil(rangoDe(1500).siguiente!), grafica: [] });
  });

  it("da la vista, lo que falta al siguiente corte y la gráfica con un punto por día", async () => {
    await setups("pun19", 11_800, 2);
    const t = await token();
    const id = decodificarSub(t);
    const hoy = fechaUtc(Date.now());
    const ayer = sumarDias(hoy, -1);
    await env.DB.prepare("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (?, ?, 1490.4)").bind(id, ayer).run();
    const s = await nuevaSesion(t, { tamano: 2, filtros: { activos: ["pun19"] } });
    for (const x of s.setups) expect((await responder(t, s.id, x, "entraria")).status).toBe(201);
    const r = await rango(t);
    expect(r.status).toBe(200);
    const p = Math.round((await puntuacionDe(id))!.puntuacion);
    const { siguiente, ...delRango } = rangoDe(p);
    expect(await r.json()).toEqual({ puntuacion: p, ...delRango, calibrando: 2, leyenda: false, siguiente: Math.ceil(siguiente!),
                                     grafica: [{ fecha: ayer, puntuacion: 1490 }, { fecha: hoy, puntuacion: p }] });
  });
});

describe("contra pisarse (decisión 3 del plan)", () => {
  /** Un registrado con una respuesta de entrenamiento pendiente, puesta a mano (como la que deja un invitado al registrarse). */
  async function pendiente(setup: string, d: string): Promise<{ id: string; sesion: string }> {
    const id = decodificarSub(await token());
    const sesion = crypto.randomUUID();
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 1)").bind(sesion, id, ahora),
      env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, ?, 1.17, -1.03, ?)")
        .bind(id, sesion, setup, d, ahora),
    ]);
    return { id, sesion };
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
    const { id, sesion } = await pendiente(f.id, "entraria");
    const otro: Glicko = { puntuacion: 1400, margen: 300, volatilidad: 0.06 };
    const db = conIntrusa("puntuaciones_setups", () => env.DB.prepare(
      "INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas) VALUES (?, 1, 1400, 300, 0.06, 1)",
    ).bind(f.id).run());
    const { porSetup, cambio } = await puntuarPendientes(db, { id, anonimo: false }, Date.now());
    const d = decision(f.id, "entraria");
    const usuario = jugarPartida(INICIAL, setupInicial(1, "facil"), d).usuario;   // jugó contra el setup que leyó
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
    const { id, sesion } = await pendiente(f.id, "entraria");
    const db = conIntrusa("puntuaciones_setups", (vez) => env.DB.prepare(vez === 0
      ? "INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas) VALUES (?, 1, 1400, 300, 0.06, 1)"
      : "UPDATE puntuaciones_setups SET puntuacion = 1390, partidas = 2 WHERE setup = ?").bind(f.id).run(), 2);
    const { porSetup } = await puntuarPendientes(db, { id, anonimo: false }, Date.now());
    expect(porSetup.has(f.id)).toBe(true);
    expect(await setupDe(f.id)).toEqual([{ nivel: 1, puntuacion: 1390, margen: 300, partidas: 2 }]);
    expect((await puntuacionDe(id))?.partidas).toBe(1);
    expect((await respuesta(sesion, f.id))!.puntua).toBe(1);
  });

  it("si otra petición del mismo usuario se adelanta, no se aplica nada del lote y se repite entero con lo releído", async () => {
    const [f] = await setups("pun22", 12_100, 1);
    const { id, sesion } = await pendiente(f.id, "entraria");
    const db = conIntrusa("puntuaciones", () => env.DB.prepare(
      "INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1600, 120, 0.06, 7, ?, ?)",
    ).bind(id, new Date().toISOString(), new Date().toISOString()).run());
    const { cambio } = await puntuarPendientes(db, { id, anonimo: false }, Date.now());
    expect(cambio).toMatchObject({ antes: { puntuacion: 1600, calibrando: 7 }, despues: { calibrando: 8 } });
    const esperado = jugarPartida({ puntuacion: 1600, margen: 120, volatilidad: 0.06 }, setupInicial(1, "facil"), decision(f.id, "entraria"));
    expect((await puntuacionDe(id))!.puntuacion).toBeCloseTo(esperado.usuario.puntuacion, 6);
    expect(await setupDe(f.id)).toMatchObject([{ partidas: 1 }]);   // el primer lote no movió el setup
    expect((await respuesta(sesion, f.id))!.puntua).toBe(1);
  });

  it("la guarda reconoce al que escribe: otra petición que dejó los mismos valores con otro instante no le vale", async () => {
    const [f] = await setups("pun29", 12_900, 1);
    const { id, sesion } = await pendiente(f.id, "entraria");
    const ahora = Date.UTC(2026, 9, 26, 12);
    const d = decision(f.id, "entraria");
    const igual = jugarPartida(INICIAL, setupInicial(1, "facil"), d).usuario;   // lo mismo que va a escribir este lote
    const db = conIntrusa("puntuaciones", () => env.DB.prepare(
      "INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, ?, ?, ?, 1, ?, ?)",
    ).bind(id, igual.puntuacion, igual.margen, igual.volatilidad, new Date(ahora - 5000).toISOString(), new Date(ahora - 5000).toISOString()).run());
    const { cambio } = await puntuarPendientes(db, { id, anonimo: false }, ahora);
    // el primer lote no se aplica (ni la respuesta queda marcada sin su partida); el segundo juega encima de lo releído
    expect(cambio).toMatchObject({ antes: { calibrando: 1 }, despues: { calibrando: 2 } });
    const u = (await puntuacionDe(id))!;
    expect(u.partidas).toBe(2);
    expect(u.puntuacion).toBeCloseTo(jugarPartida(igual, setupInicial(1, "facil"), d).usuario.puntuacion, 6);
    expect(await respuesta(sesion, f.id)).toMatchObject({ puntua: 1 });
  });

  it("el invitado no puntúa ni lee nada", async () => {
    const [f] = await setups("pun23", 12_200, 1);
    const { id, sesion } = await pendiente(f.id, "entraria");
    expect(await puntuarPendientes(env.DB, { id, anonimo: true }, Date.now())).toEqual({ porSetup: new Map(), cambio: null });
    expect(await respuesta(sesion, f.id)).toEqual({ puntua: null, puntos: null });
  });
});

describe("tope de consultas de D1 (cada sentencia de un lote cuenta como una)", () => {
  const TOPE = 40;

  /** El D1 de las pruebas, contando cada consulta suelta y cada sentencia de cada lote. */
  function contarConsultas(): { db: D1Database; consultas: () => number } {
    let n = 0;
    const contar = (s: D1PreparedStatement): D1PreparedStatement => {
      for (const m of ["first", "all", "run", "raw"] as const) {
        const original = (s[m] as (...a: unknown[]) => unknown).bind(s);
        (s as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => { n++; return original(...a); };
      }
      const bind = s.bind.bind(s);
      s.bind = (...valores: unknown[]) => contar(bind(...valores));
      return s;
    };
    const db = new Proxy(env.DB, {
      get(o, k) {
        if (k === "prepare") return (sql: string) => contar(o.prepare(sql));
        if (k === "batch") return (sentencias: D1PreparedStatement[]) => { n += sentencias.length; return o.batch(sentencias); };
        const v = Reflect.get(o, k, o);
        return typeof v === "function" ? v.bind(o) : v;
      },
    });
    return { db, consultas: () => n };
  }

  const insertarRespuesta = (usuario: string, sesion: string, setup: string, decision: string, instante: number) => env.DB.prepare(
    "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, ?, 1.2, -1, ?)",
  ).bind(usuario, sesion, setup, decision, new Date(instante).toISOString());

  it("«terminar» un examen con 50 respuestas pendientes", async () => {
    await sembrarFilas(Array.from({ length: 60 }, (_, i) => fila(13_000 + i, { activo: "pun27" })));
    const t = await token();
    const id = decodificarSub(t);
    const e = await nuevaSesion(t, { tipo: "examen", tamano: 60, filtros: { activos: ["pun27"] } });
    const antes = Date.now() - 600_000;   // puestas a mano: 50 seguidas pasarían del límite de 30 por minuto
    await env.DB.batch(e.setups.slice(0, 50).map((x, i) => insertarRespuesta(id, e.id, x, i % 3 ? "entraria" : "no_entraria", antes + i * 1000)));
    const { db, consultas } = contarConsultas();
    const r = await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t, entorno: { DB: db } });
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ puntos: Record<string, number>; puntuacion: Cambio | null; respondidas: number }>();
    expect(cuerpo.respondidas).toBe(50);
    expect(Object.keys(cuerpo.puntos)).toHaveLength(50);
    expect(cuerpo.puntuacion?.despues.calibrando).toBeNull();
    expect(consultas()).toBeLessThanOrEqual(TOPE);
  });

  it("«Tu rango» con las 60 que dejó un invitado al registrarse (20 de entrenamiento y 8 retos diarios)", async () => {
    await sembrarFilas(Array.from({ length: 60 }, (_, i) => fila(13_100 + i, { activo: "pun28" })));
    const sub = crypto.randomUUID();
    await token({ sub, proveedor: "anonymous" });
    const entrenar = crypto.randomUUID();
    const ahora = Date.now();
    const hoy = fechaUtc(ahora);
    const fechas = Array.from({ length: 8 }, (_, i) => sumarDias(hoy, i - 8));
    const diarios = fechas.map(() => crypto.randomUUID());
    const sesion = (id: string, tipo: string, estado: string, filtros: unknown) => env.DB.prepare(
      "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, ?, 1, ?, ?, 5, ?)",
    ).bind(id, sub, tipo, JSON.stringify(filtros), new Date(ahora - 3_600_000).toISOString(), estado);
    const ids = Array.from({ length: 60 }, (_, i) => idPrueba(13_100 + i));
    await env.DB.batch([
      sesion(entrenar, "entrenamiento", "en_curso", {}),
      ...diarios.map((d, i) => sesion(d, "diario", "terminada", { fecha: fechas[i] })),
      ...diarios.map((d, i) => env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, ?, ?, ?)")
        .bind(sub, fechas[i], d, new Date(ahora - 3_000_000).toISOString())),
      ...ids.slice(0, 20).map((x, i) => insertarRespuesta(sub, entrenar, x, "entraria", ahora - 3_000_000 + i * 1000)),
      ...ids.slice(20).map((x, i) => insertarRespuesta(sub, diarios[Math.floor(i / 5)], x, "entraria", ahora - 2_000_000 + i * 1000)),
    ]);
    const reg = await token({ sub });   // ya registrado: la siguiente petición cambia «anonimo» y lo puntúa todo
    const { db, consultas } = contarConsultas();
    const r = await pedir("GET", "/api/yo/rango", { token: reg, entorno: { DB: db } });
    expect(r.status).toBe(200);
    expect((await r.json<Vista>()).calibrando).toBeNull();
    expect(consultas()).toBeLessThanOrEqual(TOPE);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ? AND puntua = 1").bind(sub).first()).toEqual({ n: 60 });
    // y la semana de cada reto, rehecha: 6 R por reto (5 entradas de 1,2 R)
    const esperadas = new Map<string, number>();
    for (const f of fechas) esperadas.set(semanaDeFecha(f), (esperadas.get(semanaDeFecha(f)) ?? 0) + 1);
    const { results } = await env.DB.prepare("SELECT semana, r_total, retos FROM diario_semanas WHERE usuario = ? ORDER BY semana").bind(sub)
      .all<{ semana: string; r_total: number; retos: number }>();
    expect(results).toEqual([...esperadas].sort().map(([semana, retos]) => ({ semana, r_total: 6 * retos, retos })));
  });
});
