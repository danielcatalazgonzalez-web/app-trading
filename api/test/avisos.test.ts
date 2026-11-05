import { fechaLocal, fechaUtc, proximoInstante, sumarDias } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RETOS_POR_PASADA, claveAvisos, tareaProgramada } from "../src/avisos";
import type { Env } from "../src/env";
import { TOPE_CONSULTAS, contarConsultas, decodificarSub, pedir, sembrarReserva, sinTemporadasPorCerrar, token } from "./ayudas";
import { deB64u, descifrar, suscripcionDePrueba } from "./push-ayudas";

type Envio = { url: string; cabeceras: Record<string, string>; cuerpo: Uint8Array };

/** Un servicio push falso: apunta cada envío y responde 201 (o 410 a los endpoints caducados). */
function servicioPush(caducados: string[] = []) {
  const envios: Envio[] = [];
  const hacerFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    envios.push({ url: String(url), cabeceras: Object.fromEntries(new Headers(init?.headers).entries()), cuerpo: new Uint8Array(init?.body as ArrayBuffer) });
    return new Response(null, { status: caducados.includes(String(url)) ? 410 : 201 });
  }) as typeof fetch;
  return { envios, hacerFetch };
}

const ZONA = "Europe/Madrid";
let n = 0;
const endpoint = () => `https://fcm.googleapis.com/fcm/send/prueba-${++n}`;
const claves = await suscripcionDePrueba();

/** Una suscripción insertada a mano, con lo que haga falta cambiar. */
async function suscripcion(usuario: string, o: { endpoint?: string; aviso?: number; recordatorio?: number | null; envios?: number; enviosFecha?: string } = {}) {
  const e = o.endpoint ?? endpoint();
  await env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso,
    proximo_recordatorio, envios_fecha, envios, creada) VALUES (?, ?, ?, ?, ?, '09:00', ?, ?, ?, ?, ?, ?)`)
    .bind(e, usuario, claves.p256dh, claves.auth, ZONA, o.recordatorio === undefined ? 0 : 1, o.aviso ?? Date.parse("2100-01-01T00:00:00Z"),
          o.recordatorio ?? null, o.enviosFecha ?? null, o.envios ?? 0, new Date().toISOString()).run();
  return e;
}

/** Retos diarios completados por el usuario en esas fechas (con su sesión, por la clave ajena). */
async function completados(usuario: string, fechas: string[]) {
  for (const fecha of fechas) {
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'diario', 1, '{}', ?, 5, 'terminada')")
        .bind(id, usuario, new Date().toISOString()),
      env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, ?, ?, ?)").bind(usuario, fecha, id, new Date().toISOString()),
    ]);
  }
}

const usuarioNuevo = async () => decodificarSub(await token());

beforeEach(async () => {
  await env.DB.batch(["suscripciones_push", "diarios_jugados", "retos_diarios_setups", "retos_diarios", "reserva_diario"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});
afterEach(() => vi.restoreAllMocks());

describe("suscripciones", () => {
  it("sin claves VAPID → 503 sin_avisos", async () => {
    const r = await claveAvisos({ ...env, VAPID_PUBLICA: undefined } as unknown as Env);
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ codigo: "sin_avisos" });
    expect(await (await pedir("GET", "/api/push/clave", { token: await token() })).json()).toEqual({ clave: env.VAPID_PUBLICA });
  });

  it("suscribirse valida: endpoint de un servicio conocido por https, zona y hora; repetir actualiza; la sexta sustituye a la más antigua", async () => {
    const t = await token({ proveedor: "anonymous" });   // los invitados también
    const cuerpo = (o: Record<string, unknown> = {}) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/a", keys: { p256dh: claves.p256dh, auth: claves.auth },
      zona: ZONA, horaAviso: "09:00", recordatorio: true, ...o });
    for (const malo of [{ endpoint: "https://ejemplo.com/x" }, { endpoint: "http://fcm.googleapis.com/x" }, { zona: "Marte/Base" }, { horaAviso: "9:00" },
                        { horaAviso: "24:00" }, { keys: { p256dh: "corta", auth: claves.auth } }]) {
      expect((await pedir("PUT", "/api/push/suscripcion", { token: t, cuerpo: cuerpo(malo) })).status, JSON.stringify(malo)).toBe(400);
    }
    const esperado = proximoInstante(ZONA, "09:00", Date.now());
    expect((await pedir("PUT", "/api/push/suscripcion", { token: t, cuerpo: cuerpo() })).status).toBe(204);
    expect(await env.DB.prepare("SELECT hora_aviso, proximo_aviso, recordatorio FROM suscripciones_push").first())
      .toEqual({ hora_aviso: "09:00", proximo_aviso: esperado, recordatorio: 1 });
    expect((await pedir("PUT", "/api/push/suscripcion", { token: t, cuerpo: cuerpo({ horaAviso: "10:30", recordatorio: false }) })).status).toBe(204);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n, MAX(hora_aviso) AS hora, MAX(proximo_recordatorio) AS r FROM suscripciones_push").first())
      .toEqual({ n: 1, hora: "10:30", r: null });
    for (let i = 2; i <= 6; i++) {
      await pedir("PUT", "/api/push/suscripcion", { token: t, cuerpo: cuerpo({ endpoint: `https://fcm.googleapis.com/fcm/send/${"abcdef"[i - 1]}` }) });
    }
    const { results } = await env.DB.prepare("SELECT endpoint FROM suscripciones_push").all<{ endpoint: string }>();
    expect(results).toHaveLength(5);
    expect(results.map((r) => r.endpoint)).not.toContain("https://fcm.googleapis.com/fcm/send/a");
    expect((await pedir("DELETE", "/api/push/suscripcion", { token: t, cuerpo: { endpoint: "https://fcm.googleapis.com/fcm/send/b" } })).status).toBe(204);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM suscripciones_push").first()).toEqual({ n: 4 });
  });
});

describe("la tarea programada", () => {
  it("manda el aviso una vez y lo pasa al día siguiente a las 9:00 locales", async () => {
    const ahora = Date.parse("2026-10-20T07:05:00Z");   // 9:05 en Madrid
    const e = await suscripcion(await usuarioNuevo(), { aviso: ahora - 60_000 });
    const push = servicioPush();
    expect(await tareaProgramada(env, ahora, push.hacerFetch)).toMatchObject({ avisos: 1, recordatorios: 0, borradas: 0 });
    expect(push.envios).toHaveLength(1);
    const [envio] = push.envios;
    expect(envio.url).toBe(e);
    expect(envio.cabeceras).toMatchObject({ "content-encoding": "aes128gcm", ttl: "43200", "content-type": "application/octet-stream" });
    expect(envio.cabeceras.authorization).toMatch(/^vapid t=.+, k=/);
    expect(JSON.parse(await descifrar(envio.cuerpo, claves))).toEqual({ titulo: "El reto #9 está listo", cuerpo: "5 setups nuevos. ¿Tú entrarías?", url: "/diario" });
    expect(await env.DB.prepare("SELECT proximo_aviso, envios, envios_fecha FROM suscripciones_push").first())
      .toEqual({ proximo_aviso: Date.parse("2026-10-21T07:00:00Z"), envios: 1, envios_fecha: "2026-10-20" });
    expect((await tareaProgramada(env, ahora, push.hacerFetch)).avisos).toBe(0);
    expect(push.envios).toHaveLength(1);
  });

  it("el recordatorio, solo con racha de 2 o más y sin haber jugado hoy", async () => {
    const ahora = Date.parse("2026-10-20T18:05:00Z");   // 20:05 en Madrid
    const hoy = fechaLocal(ZONA, ahora);
    const [uno, jugado, pendiente] = [await usuarioNuevo(), await usuarioNuevo(), await usuarioNuevo()];
    await completados(uno, [sumarDias(hoy, -1)]);
    await completados(jugado, [sumarDias(hoy, -1), hoy]);
    await completados(pendiente, [sumarDias(hoy, -2), sumarDias(hoy, -1)]);
    for (const u of [uno, jugado, pendiente]) await suscripcion(u, { endpoint: `https://fcm.googleapis.com/fcm/send/${u}`, recordatorio: ahora - 60_000 });
    const push = servicioPush();
    expect(await tareaProgramada(env, ahora, push.hacerFetch)).toMatchObject({ avisos: 0, recordatorios: 1 });
    expect(push.envios.map((e) => e.url)).toEqual([`https://fcm.googleapis.com/fcm/send/${pendiente}`]);
    expect(JSON.parse(await descifrar(push.envios[0].cuerpo, claves))).toEqual(
      { titulo: "No pierdas tu racha de 2 días", cuerpo: "Juega el reto de hoy antes de medianoche.", url: "/diario" });
    const { results } = await env.DB.prepare("SELECT proximo_recordatorio AS p FROM suscripciones_push").all<{ p: number }>();
    expect(results.every((r) => r.p === Date.parse("2026-10-21T18:00:00Z"))).toBe(true);   // todos, al día siguiente
  });

  it("como mucho 2 al día: con 2 envíos hoy no manda nada y reprograma", async () => {
    const ahora = Date.parse("2026-10-20T07:05:00Z");
    await suscripcion(await usuarioNuevo(), { aviso: ahora - 60_000, envios: 2, enviosFecha: "2026-10-20" });
    const push = servicioPush();
    expect((await tareaProgramada(env, ahora, push.hacerFetch)).avisos).toBe(0);
    expect(push.envios).toHaveLength(0);
    expect(await env.DB.prepare("SELECT proximo_aviso FROM suscripciones_push").first()).toEqual({ proximo_aviso: Date.parse("2026-10-21T07:00:00Z") });
  });

  it("borra las suscripciones caducadas (410)", async () => {
    const ahora = Date.parse("2026-10-20T07:05:00Z");
    const e = await suscripcion(await usuarioNuevo(), { aviso: ahora - 60_000 });
    expect(await tareaProgramada(env, ahora, servicioPush([e]).hacerFetch)).toMatchObject({ avisos: 0, borradas: 1 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM suscripciones_push").first()).toEqual({ n: 0 });
  });

  it("con 50 avisos vencidos, la pasada no pasa del tope de consultas de D1 (variante del §3.6 de la auditoría del 2026-10-28)", async () => {
    const ahora = Date.parse("2026-10-20T07:05:00Z");
    const usuario = await usuarioNuevo();
    const todas: string[] = [];
    for (let i = 0; i < 50; i++) todas.push(await suscripcion(usuario, { aviso: ahora - 60_000 - i }));
    const caducadas = todas.slice(0, 2);
    const push = servicioPush(caducadas);
    const { db, consultas } = contarConsultas();
    expect(await tareaProgramada({ ...env, DB: db } as unknown as Env, ahora, push.hacerFetch)).toMatchObject({ avisos: 48, borradas: 2 });
    expect(consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
    expect(push.envios).toHaveLength(50);
    const { results } = await env.DB.prepare("SELECT proximo_aviso, envios, envios_fecha, COUNT(*) AS n FROM suscripciones_push GROUP BY 1, 2, 3").all();
    expect(results).toEqual([{ proximo_aviso: Date.parse("2026-10-21T07:00:00Z"), envios: 1, envios_fecha: "2026-10-20", n: 48 }]);
  });

  it("de 50 en 50: con 60 avisos vencidos, 50 y luego 10", async () => {
    const ahora = Date.parse("2026-10-20T07:05:00Z");
    const usuario = await usuarioNuevo();
    for (let i = 0; i < 60; i++) await suscripcion(usuario, { aviso: ahora - 60_000 - i });
    const push = servicioPush();
    expect((await tareaProgramada(env, ahora, push.hacerFetch)).avisos).toBe(50);
    expect((await tareaProgramada(env, ahora, push.hacerFetch)).avisos).toBe(10);
    expect(push.envios).toHaveLength(60);
  });

  it("prepara los retos hasta 7 días vista, de 2 en 2 por pasada (auditoría del 2026-11-04, §3.3.4)", async () => {
    await sembrarReserva(8, 20, 70_000);
    const ahora = Date.now();
    expect((await tareaProgramada(env, ahora, servicioPush().hacerFetch)).preparados).toBe(RETOS_POR_PASADA);
    for (let pasada = 0; pasada < 4; pasada++) await tareaProgramada(env, ahora, servicioPush().hacerFetch);
    const { results } = await env.DB.prepare("SELECT fecha FROM retos_diarios ORDER BY fecha").all<{ fecha: string }>();
    const hoy = fechaUtc(ahora);
    for (let d = 0; d <= 7; d++) expect(results.map((r) => r.fecha)).toContain(sumarDias(hoy, d));
  });

  it("avisa en el registro cuando quedan menos de 30 días de reserva", async () => {
    await sembrarReserva(8, 12, 72_000);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    await tareaProgramada(env, Date.now(), servicioPush().hacerFetch);
    expect(aviso).toHaveBeenCalledWith(expect.stringMatching(/^Reserva del reto diario: quedan \d+ setups libres/));
  });
});

describe("la tarea programada aguanta y no gasta de más", () => {
  it("si falla preparar los retos, los avisos salen igual", async () => {
    const ahora = Date.parse("2026-10-20T07:05:00Z");
    await suscripcion(await usuarioNuevo(), { aviso: ahora - 60_000 });
    const push = servicioPush();
    // una base que falla justo al mirar los retos creados
    const caida = new Proxy(env.DB, { get(o, k) {
      if (k === "prepare") return (sql: string) => { if (sql.includes("FROM retos_diarios")) throw new Error("D1 caído"); return o.prepare(sql); };
      const v = Reflect.get(o, k);
      return typeof v === "function" ? v.bind(o) : v;
    } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await tareaProgramada({ ...env, DB: caida } as unknown as Env, ahora, push.hacerFetch);
    expect(r).toMatchObject({ preparados: 0, avisos: 1 });
  });

  it("solo cuenta la reserva cuando acaba de preparar retos", async () => {
    await sembrarReserva(8, 12, 74_000);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ahora = Date.now();
    let pasadas = 0;
    while ((await tareaProgramada(env, ahora, servicioPush().hacerFetch)).preparados > 0) pasadas++;   // de 2 en 2
    expect(aviso).toHaveBeenCalledTimes(pasadas);
    await tareaProgramada(env, ahora, servicioPush().hacerFetch);   // ya está todo preparado: no vuelve a contar
    expect(aviso).toHaveBeenCalledTimes(pasadas);
  });

  it("una pasada que prepara retos hace también el mantenimiento que cabe, sin pasar del tope de D1 (auditoría del 2026-11-04, §3.2.4)", async () => {
    await sembrarReserva(8, 20, 76_000);
    const ahora = Date.now();
    await sinTemporadasPorCerrar(ahora);
    const invitado = crypto.randomUUID();   // 100 días sin nada (se borran a los 90)
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, 1, ?)").bind(invitado, new Date(ahora - 100 * 86_400_000).toISOString()).run();
    const contador = contarConsultas();
    const primera = await tareaProgramada({ ...env, DB: contador.db }, ahora, servicioPush().hacerFetch);
    expect(primera).toMatchObject({ preparados: RETOS_POR_PASADA, invitadosBorrados: 1 });
    expect(contador.consultas()).toBeLessThanOrEqual(50);
  });
});

// el cuerpo cifrado lleva la clave pública efímera del servidor (65 bytes, 0x04…), no la de la suscripción
it("cada aviso va cifrado para su suscripción", async () => {
  const ahora = Date.parse("2026-10-20T07:05:00Z");
  await suscripcion(await usuarioNuevo(), { aviso: ahora - 60_000 });
  const push = servicioPush();
  await tareaProgramada(env, ahora, push.hacerFetch);
  expect(push.envios[0].cuerpo.slice(21, 86)).not.toEqual(deB64u(claves.p256dh));
});
