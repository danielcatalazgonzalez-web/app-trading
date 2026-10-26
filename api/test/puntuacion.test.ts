import {
  type DecisionRevelada, type Glicko, MARGEN_INICIAL, PUNTUACION_INICIAL, VOLATILIDAD_INICIAL, envejecer, fechaUtc, jugarPartida, periodoDe,
  rangoDe, semanaDeFecha, setupInicial, sumarDias,
} from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { puntuarPendientes } from "../src/puntuacion";
import { decodificarSub, fila, nuevaSesion, pedir, responder, sembrarCompletos, sembrarMes, sembrarReserva, token, vaciarTablasRangos } from "./ayudas";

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

  it("en la fusión, las respuestas movidas llegan sin puntuar y puntúan en la siguiente llamada", async () => {
    await setups("pun11", 11_000, 2);
    const cuenta = await token();
    const idCuenta = decodificarSub(cuenta);
    const inv = await token({ proveedor: "anonymous" });
    const s = await nuevaSesion(inv, { tamano: 2, filtros: { activos: ["pun11"] } });
    for (const x of s.setups) await responder(inv, s.id, x, "no_entraria");
    const fusion = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
    expect(await fusion.json()).toEqual({ movidas: 2 });
    for (const x of s.setups) expect(await respuesta(s.id, x)).toEqual({ puntua: null, puntos: null });
    expect(await puntuacionDe(idCuenta)).toBeNull();
    expect((await (await rango(cuenta)).json<Vista>()).calibrando).toBe(2);
    for (const x of s.setups) expect((await respuesta(s.id, x))!.puntua).toBe(1);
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

  it("el invitado no puntúa ni lee nada", async () => {
    const [f] = await setups("pun23", 12_200, 1);
    const { id, sesion } = await pendiente(f.id, "entraria");
    expect(await puntuarPendientes(env.DB, { id, anonimo: true }, Date.now())).toEqual({ porSetup: new Map(), cambio: null });
    expect(await respuesta(sesion, f.id)).toEqual({ puntua: null, puntos: null });
  });
});
