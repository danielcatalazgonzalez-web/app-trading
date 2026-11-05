/**
 * La tarea programada con un presupuesto de consultas por pasada (auditoría del 2026-11-04, §3.2.4 y §3.3.4; arnés G e
 * I): antes hacía un solo paso de mantenimiento por pasada, el primero con trabajo, y con muchos participantes que avisar
 * se paraban el borrado de invitados (90 días) y el de eventos (30 días); y la primera pasada tras publicar preparaba 9
 * retos diarios de golpe, con 85 consultas (D1 admite unas 50 por ejecución en el plan gratuito).
 */
import { SETUPS_DUELO, fechaUtc } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { tareaProgramada } from "../src/avisos";
import type { VistaDuelo } from "../src/duelos";
import { borrarInvitadosInactivos } from "../src/limpieza";
import { conApodo, contarConsultas, decodificarSub, fila, nuevaSesion, pedir, responder, sembrarCompletos, sembrarReserva, token } from "./ayudas";

const ok = async () => new Response(null, { status: 201 });

it("la primera pasada tras publicar no pasa de 50 consultas: prepara los retos en varias pasadas (arnés G: 85)", async () => {
  await sembrarReserva(8, 40, 600_000);
  const ahora = Date.now();
  for (let pasada = 0; pasada < 4; pasada++) {
    const contador = contarConsultas();
    await tareaProgramada({ ...env, DB: contador.db }, ahora + pasada * 900_000, ok);
    expect(contador.consultas()).toBeLessThanOrEqual(50);
  }
  // al cabo de unas pasadas están todos los días que se preparan por adelantado
  const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM retos_diarios").first<{ n: number }>())!;
  expect(n).toBeGreaterThanOrEqual(8);
});

it("con 150 participantes del torneo por avisar, el invitado inactivo se borra en la primera pasada (arnés I: en la 18)", async () => {
  const semana = "2026-10-19";
  await env.DB.prepare("INSERT OR IGNORE INTO semanales (semana, intento, creado, azar, cerrado) VALUES (?, 'x', ?, 0, ?)")
    .bind(semana, "2026-10-19T00:00:00Z", "2026-10-26T00:05:00Z").run();
  const ids = Array.from({ length: 150 }, (_, i) => `mant${i}`);
  for (let i = 0; i < ids.length; i += 25) {
    const t = ids.slice(i, i + 25);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO usuarios (id, anonimo, creado) VALUES ${t.map(() => "(?, 0, ?)").join(", ")}`).bind(...t.flatMap((u) => [u, "2026-10-01T00:00:00Z"])),
      env.DB.prepare(`INSERT INTO semanal_participantes (semana, usuario, sesion, contestados, avisado) VALUES ${t.map(() => "(?, ?, ?, 1, 0)").join(", ")}`)
        .bind(...t.flatMap((u) => [semana, u, crypto.randomUUID()])),
    ]);
  }
  const viejo = `viejo-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, 1, ?)").bind(viejo, new Date(Date.now() - 100 * 86_400_000).toISOString()).run();
  const contador = contarConsultas();
  await tareaProgramada({ ...env, DB: contador.db }, Date.now(), ok);
  expect(contador.consultas()).toBeLessThanOrEqual(50);
  expect(await env.DB.prepare("SELECT 1 AS si FROM usuarios WHERE id = ?").bind(viejo).first()).toBeNull();
  // y el aviso también avanzó en la misma pasada
  const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM semanal_participantes WHERE semana = ? AND avisado = 1").bind(semana).first<{ n: number }>())!;
  expect(n).toBeGreaterThan(0);
});

it("el borrado de invitados, con solo sus tablas, no deja nada suyo en ninguna (como el arnés E con una cuenta)", async () => {
  await sembrarCompletos(Array.from({ length: 30 }, (_, i) => fila(620_000 + i)));
  await sembrarReserva(8, 20, 640_000);
  const g = await token({ proveedor: "anonymous" });
  const id = decodificarSub(g);
  // todo lo que puede hacer un invitado: Entrenar, el reto diario, aceptar un duelo, avisos y eventos
  const s = await nuevaSesion(g, { tamano: 3 });
  for (const x of s.setups) await responder(g, s.id, x, "entraria");
  const diario = await (await pedir("POST", "/api/diario", { token: g, cuerpo: { fecha: fechaUtc(Date.now()) } })).json<{ sesion: string; setups: string[] }>();
  for (const x of diario.setups) await responder(g, diario.sesion, x, "entraria");
  const retador = await conApodo();
  const duelo = await (await pedir("POST", "/api/duelos", { token: retador.t })).json<VistaDuelo>();
  const aceptado = await (await pedir("POST", `/api/duelos/${duelo.codigo}/aceptar`, { token: g })).json<VistaDuelo>();
  for (const x of aceptado.tuSesion!.setups.slice(0, SETUPS_DUELO)) await responder(g, aceptado.tuSesion!.sesion, x, "compra");
  const b64u = (x: Uint8Array) => btoa(String.fromCharCode(...x)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const clave = new Uint8Array(65);
  clave[0] = 4;
  clave.fill(3, 1);
  expect((await pedir("PUT", "/api/push/suscripcion", { token: g, cuerpo: { endpoint: `https://fcm.googleapis.com/fcm/send/inv-${id}`,
    keys: { p256dh: b64u(clave), auth: b64u(new Uint8Array(16).fill(3)) }, zona: "Europe/Madrid", horaAviso: "09:00", recordatorio: true } })).status).toBe(204);
  await pedir("GET", "/api/yo", { token: g });
  // todo de hace 100 días
  const viejo = new Date(Date.now() - 100 * 86_400_000).toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE usuarios SET creado = ? WHERE id = ?").bind(viejo, id),
    env.DB.prepare("UPDATE sesiones SET creada = ? WHERE usuario = ?").bind(viejo, id),
    env.DB.prepare("UPDATE respuestas SET creada = ? WHERE usuario = ?").bind(viejo, id),
  ]);
  expect(Object.keys(await tablasCon(id)).length).toBeGreaterThan(5);
  const contador = contarConsultas();
  expect(await borrarInvitadosInactivos({ ...env, DB: contador.db }, Date.now())).toBeGreaterThanOrEqual(1);
  expect(contador.consultas()).toBeLessThanOrEqual(14);   // con todas las tablas eran unas 37
  expect(await tablasCon(id)).toEqual({});
});

/** Las tablas y columnas de texto donde aparece el id. */
async function tablasCon(id: string): Promise<Record<string, number>> {
  const { results: tablas } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
  ).all<{ name: string }>();
  const hallado: Record<string, number> = {};
  for (const { name } of tablas) {
    const { results: columnas } = await env.DB.prepare(`PRAGMA table_info(${name})`).all<{ name: string; type: string }>();
    for (const c of columnas.filter((x) => x.type.toUpperCase().includes("TEXT") || x.type === "")) {
      const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${name} WHERE "${c.name}" = ?`).bind(id).first<{ n: number }>())!.n;
      if (n > 0) hallado[`${name}.${c.name}`] = n;
    }
  }
  return hallado;
}
