/**
 * Privacidad y endurecimiento (auditoría del 2026-11-04, §3.1.2 y §3.1.3): la IP solo se apunta en las peticiones
 * rechazadas que parecen un ataque, no en el uso normal (la primera visita de cada persona da 403 «sin_alta»); y quien
 * conoce la URL push de otra persona no se queda su suscripción.
 */
import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import { noEncontradoPorRegla } from "../src/http";
import { registrarRechazo } from "../src/registro";
import { conApodo, decodificarSub, pedir, token } from "./ayudas";

const IP = "203.0.113.9";
afterEach(() => vi.restoreAllMocks());

/** Las líneas de «peticion_rechazada» que deja una petición. */
async function rechazos(metodo: string, ruta: string, o: Parameters<typeof pedir>[2] = {}): Promise<{ estado: number; lineas: string[] }> {
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
  const r = await pedir(metodo, ruta, { ip: IP, ...o });
  const lineas = aviso.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("peticion_rechazada"));
  aviso.mockRestore();
  return { estado: r.status, lineas };
}

it("la primera visita de cada persona (403 sin_alta) no deja su IP en el registro", async () => {
  const { estado, lineas } = await rechazos("GET", "/api/yo", { token: await token({ alta: false }) });
  expect(estado).toBe(403);
  expect(lineas).toEqual([]);
});

it("las reglas del juego (solo registrados, sin apodo, el tope del invitado) no dejan la IP", async () => {
  const invitado = await token({ proveedor: "anonymous" });
  expect(await rechazos("GET", "/api/rankings/puntuacion", { token: invitado })).toEqual({ estado: 403, lineas: [] });
  const sinApodo = await conApodo({ apodo: null });
  expect(await rechazos("POST", "/api/duelos", { token: sinApodo.t })).toEqual({ estado: 403, lineas: [] });
});

// revisión final: la política dice que las negativas normales no apuntan la IP, y estas aún lo hacían
it("tampoco un perfil que no está disponible ni un reto diario fuera de fecha", async () => {
  const j = await conApodo();
  expect(await rechazos("GET", "/api/perfiles/nadie_se_llama_asi", { token: j.t })).toEqual({ estado: 404, lineas: [] });
  expect(await rechazos("GET", "/api/diario?fecha=2001-01-01", { token: j.t })).toEqual({ estado: 400, lineas: [] });
});

it("un 404 por una regla del juego (un setup reservado, un resultado aún oculto) no deja la IP; el de algo que no existe, sí", () => {
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
  const peticion = new Request("https://app.test/api/sesiones/x/setups/y", { headers: { "CF-Connecting-IP": IP } });
  const regla = noEncontradoPorRegla();
  expect([regla.estado, regla.codigo]).toEqual([404, "no_encontrado"]);   // para la app, igual que cualquier 404
  registrarRechazo(peticion, regla.estado, regla.message, regla.codigo, regla.usoNormal);
  expect(aviso).not.toHaveBeenCalled();
  registrarRechazo(peticion, 404, "No encontrado", "no_encontrado");
  expect(String(aviso.mock.calls[0]?.[0])).toContain(IP);
});

it("un pase caducado (401) no deja la IP; uno de otro proyecto, sí", async () => {
  const caducado = await token({ caduca: Math.floor(Date.now() / 1000) - 60 });
  expect(await rechazos("GET", "/api/yo", { token: caducado })).toEqual({ estado: 401, lineas: [] });
  const falso = await rechazos("GET", "/api/yo", { token: await token({ proyecto: "otro-proyecto" }) });
  expect(falso.estado).toBe(401);
  expect(falso.lineas.join("\n")).toContain(IP);
});

const b64u = (x: Uint8Array) => btoa(String.fromCharCode(...x)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const suscripcion = (endpoint: string, relleno: number) => {
  const clave = new Uint8Array(65);
  clave[0] = 4;
  clave.fill(relleno, 1);
  return { endpoint, keys: { p256dh: b64u(clave), auth: b64u(new Uint8Array(16).fill(relleno)) }, zona: "Europe/Madrid", horaAviso: "09:00", recordatorio: false };
};
const duena = async (endpoint: string) =>
  (await env.DB.prepare("SELECT usuario FROM suscripciones_push WHERE endpoint = ?").bind(endpoint).first<{ usuario: string }>())?.usuario;

it("quien conoce la URL push de otra persona no se queda su suscripción (arnés F)", async () => {
  const [a, b] = [await token(), await token()];
  const endpoint = `https://fcm.googleapis.com/fcm/send/privacidad-${crypto.randomUUID()}`;
  expect((await pedir("PUT", "/api/push/suscripcion", { token: a, cuerpo: suscripcion(endpoint, 7) })).status).toBe(204);
  expect((await pedir("PUT", "/api/push/suscripcion", { token: b, cuerpo: suscripcion(endpoint, 9) })).status).toBe(204);
  expect(await duena(endpoint)).toBe(decodificarSub(a));
});

it("el mismo dispositivo que cambia de cuenta (mismas claves) sí se lleva su suscripción", async () => {
  const [a, b] = [await token(), await token()];
  const endpoint = `https://fcm.googleapis.com/fcm/send/privacidad-${crypto.randomUUID()}`;
  await pedir("PUT", "/api/push/suscripcion", { token: a, cuerpo: suscripcion(endpoint, 5) });
  await pedir("PUT", "/api/push/suscripcion", { token: b, cuerpo: suscripcion(endpoint, 5) });
  expect(await duena(endpoint)).toBe(decodificarSub(b));
});
