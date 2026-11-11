import { HORAS_DUELO, SETUPS_DUELO, fechaLocal, periodoAnterior, periodoDe } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { crearApp } from "../src/app";
import { PRESUPUESTO_PASADA, avisarSemanal, tareaProgramada } from "../src/avisos";
import type { VistaDuelo } from "../src/duelos";
import type { Env } from "../src/env";
import {
  TOPE_CONSULTAS, clavesPrueba, conApodo, contarConsultas, fila, pedir, retirarCatalogo, sembrarCompletos, sembrarSemanal, sinTemporadasPorCerrar,
  turnstilePrueba, vaciarTablasRangos,
} from "./ayudas";
import { descifrar, suscripcionDePrueba } from "./push-ayudas";

type Envio = { url: string; cuerpo: Uint8Array };
/** Un servicio push falso: apunta cada envío y responde 201. */
function servicioPush() {
  const envios: Envio[] = [];
  const hacerFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    envios.push({ url: String(url), cuerpo: new Uint8Array(init?.body as ArrayBuffer) });
    return new Response(null, { status: 201 });
  }) as typeof fetch;
  return { envios, hacerFetch };
}
const ZONA = "Europe/Madrid";
const claves = await suscripcionDePrueba();
let n = 0;
async function suscripcion(usuario: string, o: { envios?: number; enviosFecha?: string } = {}) {
  const e = `https://fcm.googleapis.com/fcm/send/competir-${++n}`;
  await env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso,
    proximo_recordatorio, envios_fecha, envios, creada) VALUES (?, ?, ?, ?, ?, '09:00', 0, ?, NULL, ?, ?, ?)`)
    .bind(e, usuario, claves.p256dh, claves.auth, ZONA, Date.parse("2100-01-01T00:00:00Z"), o.enviosFecha ?? null, o.envios ?? 0, new Date().toISOString()).run();
  return e;
}
const aviso = async (e: Envio) => JSON.parse(await descifrar(e.cuerpo, claves));

beforeEach(async () => {
  await vaciarTablasRangos();
  await env.DB.batch(["suscripciones_push", "reserva_diario"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

/** Un torneo de una semana pasada ya cerrado, con sus participantes y lo que contestó cada uno. */
async function torneoCerrado(semana: string, participantes: { usuario: string; contestados: number }[]) {
  await env.DB.prepare("INSERT INTO semanales (semana, intento, creado, azar, cerrado) VALUES (?, 'x', ?, 0.5, ?)")
    .bind(semana, "2026-11-02T00:00:00Z", "2026-11-09T00:00:00Z").run();
  for (const p of participantes) {
    await env.DB.prepare("INSERT INTO semanal_participantes (semana, usuario, sesion, contestados, puntuado) VALUES (?, ?, ?, ?, 1)")
      .bind(semana, p.usuario, crypto.randomUUID(), p.contestados).run();
  }
}

it("el lunes, quien jugó el torneo recibe «Ya están los resultados del torneo», de día, sin pasar de 2 avisos al día y una sola vez", async () => {
  const [u1, u2, u3, u4] = [await conApodo(), await conApodo(), await conApodo(), await conApodo()];
  await torneoCerrado("2026-11-02", [{ usuario: u1.id, contestados: 3 }, { usuario: u2.id, contestados: 0 }, { usuario: u3.id, contestados: 2 },
                                      { usuario: u4.id, contestados: 1 }]);
  const lunes = Date.parse("2026-11-09T09:00:00Z");   // las 10:00 en Madrid
  const e1 = await suscripcion(u1.id);
  await suscripcion(u2.id);
  await suscripcion(u3.id, { envios: 2, enviosFecha: fechaLocal(ZONA, lunes) });   // ya lleva 2 hoy
  // de madrugada, nada: se espera a que sea de día
  const noche = servicioPush();
  expect(await avisarSemanal(env, Date.parse("2026-11-09T02:00:00Z"), noche.hacerFetch)).toBe(1);   // solo u4, que no tiene suscripciones
  expect(noche.envios).toHaveLength(0);
  const push = servicioPush();
  await avisarSemanal(env, lunes, push.hacerFetch);
  expect(push.envios.map((e) => e.url)).toEqual([e1]);
  expect(await aviso(push.envios[0])).toEqual({ titulo: "Ya están los resultados del torneo", cuerpo: "Mira tu puesto y tus puntos.",
                                                url: "/competir/semanal/2026-11-02" });
  expect(await env.DB.prepare("SELECT envios FROM suscripciones_push WHERE endpoint = ?").bind(e1).first()).toEqual({ envios: 1 });
  const { results } = await env.DB.prepare("SELECT usuario, avisado FROM semanal_participantes ORDER BY id").all();
  expect(results).toEqual([{ usuario: u1.id, avisado: 1 }, { usuario: u2.id, avisado: 0 }, { usuario: u3.id, avisado: 1 }, { usuario: u4.id, avisado: 1 }]);
  const otra = servicioPush();
  await avisarSemanal(env, lunes + 60_000, otra.hacerFetch);
  expect(otra.envios).toHaveLength(0);
});

it("cuando el rival termina el duelo, al otro le llega «Tu rival ha terminado el duelo»", async () => {
  await retirarCatalogo();
  await sembrarCompletos(Array.from({ length: 20 }, (_, i) => fila(950_000 + i)));
  const push = servicioPush();
  const app = crearApp({ claves: clavesPrueba, verificarTurnstile: turnstilePrueba, fetchExterno: push.hacerFetch });
  const [a, b] = [await conApodo(), await conApodo()];
  const ea = await suscripcion(a.id);
  const va = await (await pedir("POST", "/api/duelos", { token: a.t }, app)).json<VistaDuelo>();
  const vb = await (await pedir("POST", `/api/duelos/${va.codigo}/aceptar`, { token: b.t }, app)).json<VistaDuelo>();
  const responder = (t: string, v: VistaDuelo, setup: string) =>
    pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: v.tuSesion!.sesion, setup, decision: "compra" } }, app);
  for (const s of va.tuSesion!.setups) await responder(a.t, va, s);
  for (const s of vb.tuSesion!.setups) await responder(b.t, vb, s);
  expect(push.envios.map((e) => e.url)).toEqual([ea]);
  expect(await aviso(push.envios[0])).toEqual({ titulo: "Tu rival ha terminado el duelo", cuerpo: "Mira quién ha ganado.", url: `/duelo/${va.codigo}` });
  expect(SETUPS_DUELO).toBe(va.tuSesion!.setups.length);
});

it("con todo por hacer, cada pasada de la tarea programada cabe en el tope de consultas y, pasada a pasada, todo se hace", async () => {
  const dia = new Date();
  dia.setUTCHours(10, 0, 0, 0);   // de día en Madrid: los avisos del torneo salen
  const ahora = dia.getTime();
  const actual = periodoDe("semana", ahora).clave;
  // un torneo de la semana pasada por cerrar, con participantes por puntuar y avisar
  await sembrarSemanal({ base: 960_000 });
  const pasada = periodoAnterior("semana", actual);
  await env.DB.prepare("INSERT INTO semanales (semana, intento, creado) VALUES (?, 'x', ?)").bind(pasada, new Date(ahora).toISOString()).run();
  const { results } = await env.DB.prepare("SELECT setup FROM reserva_diario WHERE uso = 'semanal' LIMIT 20").all<{ setup: string }>();
  await env.DB.batch(results.map((r, i) => env.DB.prepare("INSERT INTO semanal_setups (semana, orden, setup) VALUES (?, ?, ?)").bind(pasada, i, r.setup)));
  for (let i = 0; i < 10; i++) {
    const j = await conApodo();
    const sesion = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'semanal', 2, '{}', ?, 20)").bind(sesion, j.id, new Date(ahora).toISOString()),
      env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 2, 'compra', 1.2, -1, ?)")
        .bind(j.id, sesion, results[0].setup, new Date(ahora).toISOString()),
      env.DB.prepare("INSERT INTO semanal_participantes (semana, usuario, sesion, contestados, r_total, ultima) VALUES (?, ?, ?, 1, 1.2, ?)")
        .bind(pasada, j.id, sesion, new Date(ahora).toISOString()),
    ]);
    await suscripcion(j.id);
  }
  // una temporada de rango por cerrar y duelos caducados
  await env.DB.prepare(`INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima)
                        VALUES (?, 1800, 60, 0.06, 40, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2000-T1', 1800)`).bind((await conApodo()).id).run();
  await duelosCaducados(ahora);
  const porPasada: number[] = [];
  const todos = async (columna: "avisado" | "puntuado") =>
    (await env.DB.prepare(`SELECT COUNT(*) AS n FROM semanal_participantes WHERE semana = ? AND ${columna} = 0`).bind(pasada).first<{ n: number }>())!.n === 0;
  let avisadosEn = -1;
  let puntuadosEn = -1;
  for (let k = 0; k < 22; k++) {   // una cada 15 minutos, como el cron
    const { db, consultas } = contarConsultas();
    await tareaProgramada({ ...env, DB: db } as unknown as Env, ahora + k * 15 * 60_000, servicioPush().hacerFetch);
    porPasada.push(consultas());
    if (avisadosEn < 0 && await todos("avisado")) avisadosEn = k;
    if (puntuadosEn < 0 && await todos("puntuado")) puntuadosEn = k;
  }
  expect(Math.max(...porPasada)).toBeLessThanOrEqual(PRESUPUESTO_PASADA);
  // el aviso del lunes no espera a que la tarea los puntúe a todos: cada uno puntúa también al entrar (revisión final)
  expect(avisadosEn).toBeGreaterThanOrEqual(0);
  expect(avisadosEn).toBeLessThan(puntuadosEn);
  expect(await env.DB.prepare("SELECT cerrado IS NOT NULL AS cerrado FROM semanales WHERE semana = ?").bind(pasada).first()).toEqual({ cerrado: 1 });
  expect(await env.DB.prepare("SELECT 1 AS hay FROM semanales WHERE semana = ?").bind(actual).first()).toEqual({ hay: 1 });
  expect((await env.DB.prepare("SELECT puntuado, avisado FROM semanal_participantes WHERE semana = ?").bind(pasada).all()).results)
    .toEqual(Array(10).fill({ puntuado: 1, avisado: 1 }));
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM duelos WHERE estado = 'abierto'").first()).toEqual({ n: 0 });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM puntuaciones WHERE temporada = '2000-T1'").first()).toEqual({ n: 0 });
});

it("una pasada no junta los duelos caducados con el borrado de invitados: cada una cabe en el tope (revisión final, 54 consultas)", async () => {
  const ahora = Date.now();
  await sinTemporadasPorCerrar(ahora);
  await duelosCaducados(ahora);
  const invitado = crypto.randomUUID();   // 100 días sin nada (se borran a los 90)
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, 1, ?)").bind(invitado, new Date(ahora - 100 * 86_400_000).toISOString()).run();
  const porPasada: number[] = [];
  for (let k = 0; k < 2; k++) {
    const { db, consultas } = contarConsultas();
    await tareaProgramada({ ...env, DB: db } as unknown as Env, ahora + k * 15 * 60_000, servicioPush().hacerFetch);
    porPasada.push(consultas());
  }
  expect(Math.max(...porPasada)).toBeLessThanOrEqual(TOPE_CONSULTAS);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM duelos WHERE estado = 'abierto'").first()).toEqual({ n: 0 });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(invitado).first()).toEqual({ n: 0 });
});

/** Tres duelos abiertos de un retador, caducados hace una hora. */
async function duelosCaducados(ahora: number) {
  const retador = await conApodo();
  for (let i = 0; i < 3; i++) {
    await env.DB.prepare(`INSERT INTO duelos (codigo, retador, setups, creado, caduca) VALUES (?, ?, '[]', ?, ?)`)
      .bind(`caducado${"abc"[i]}aaaaaaa`, retador.id, new Date(ahora - (HORAS_DUELO + 2) * 3_600_000).toISOString(),
            new Date(ahora - 3_600_000).toISOString()).run();
  }
}
