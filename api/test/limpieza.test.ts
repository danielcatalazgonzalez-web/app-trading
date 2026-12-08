import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { tareaProgramada } from "../src/avisos";
import { borrarInvitadosInactivos } from "../src/limpieza";
import { idPrueba, pedir, sinTemporadasPorCerrar, token } from "./ayudas";

const DIA_MS = 86_400_000;
const AHORA = Date.parse("2026-10-20T03:00:00Z");
const hace = (dias: number) => new Date(AHORA - dias * DIA_MS).toISOString();

/** Un usuario creado hace `creado` días, con una sesión, una respuesta y una suscripción de hace `actividad` días. */
async function usuario(o: { anonimo?: boolean; creado: number; actividad?: number }): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, ?, ?)").bind(id, o.anonimo === false ? 0 : 1, hace(o.creado)).run();
  if (o.actividad !== undefined) {
    const sesion = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(sesion, id, hace(o.actividad)),
      env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'dudo', 1, -1, ?)")
        .bind(id, sesion, idPrueba(1), hace(o.actividad)),
      env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, '2026-09-19', ?, ?)").bind(id, sesion, hace(o.actividad)),
      env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso, creada)
        VALUES (?, ?, 'p', 'a', 'Europe/Madrid', '09:00', 0, 4102444800000, ?)`).bind(`https://fcm.googleapis.com/fcm/send/${id}`, id, hace(o.actividad)),
    ]);
  }
  return id;
}

const queda = async (id: string) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(id).first<{ n: number }>())!.n === 1;

beforeEach(async () => {
  await env.DB.batch(["suscripciones_push", "diarios_jugados", "respuestas", "sesion_setups", "retos_fondeo", "sesiones", "usuarios"]
    .map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("los invitados sin actividad en 90 días se borran solos", () => {
  it("con todo lo suyo", async () => {
    const id = await usuario({ creado: 91, actividad: 91 });
    expect(await borrarInvitadosInactivos(env, AHORA)).toBe(1);
    for (const [tabla, col] of [["usuarios", "id"], ["sesiones", "usuario"], ["respuestas", "usuario"], ["suscripciones_push", "usuario"], ["diarios_jugados", "usuario"]]) {
      expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${col} = ?`).bind(id).first(), tabla).toEqual({ n: 0 });
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesion_setups").first()).toEqual({ n: 0 });
  });

  it("a los 89 días sin actividad sigue; a los 91 se borra", async () => {
    const sigue = await usuario({ creado: 89, actividad: 89 });
    const vence = await usuario({ creado: 91, actividad: 91 });
    expect(await borrarInvitadosInactivos(env, AHORA)).toBe(1);
    expect([await queda(sigue), await queda(vence)]).toEqual([true, false]);
  });

  it("no toca al invitado con actividad reciente", async () => {
    const id = await usuario({ creado: 100, actividad: 10 });
    expect(await borrarInvitadosInactivos(env, AHORA)).toBe(0);
    expect(await queda(id)).toBe(true);
  });

  it("no toca a los registrados ni a los invitados recién creados", async () => {
    const registrado = await usuario({ anonimo: false, creado: 60 });
    const nuevo = await usuario({ creado: 5 });
    expect(await borrarInvitadosInactivos(env, AHORA)).toBe(0);
    expect([await queda(registrado), await queda(nuevo)]).toEqual([true, true]);
  });

  it("no borra una cuenta registrada aunque le llegue un pase viejo de invitado", async () => {
    const id = crypto.randomUUID();
    // con la hora real y no con AHORA, como el pase: caduca con el reloj de verdad
    const creado = new Date(Date.now() - 100 * DIA_MS).toISOString();
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES (?, 0, ?)").bind(id, creado).run();
    const viejo = await token({ sub: id, proveedor: "anonymous", alta: false });   // de antes de registrarse
    expect((await pedir("GET", "/api/yo", { token: viejo })).status).toBe(200);
    expect(await borrarInvitadosInactivos(env, Date.now())).toBe(0);
    expect(await queda(id)).toBe(true);
  });

  it("de 50 en 50", async () => {
    for (let i = 0; i < 60; i++) await usuario({ creado: 91 + i });
    expect(await borrarInvitadosInactivos(env, AHORA)).toBe(50);
    expect(await borrarInvitadosInactivos(env, AHORA)).toBe(10);
  });

  it("la tarea programada borra un lote en cada pasada sin otro mantenimiento, a cualquier hora: 60 vencidos se van en dos (auditoría del 2026-10-28, §3.3)", async () => {
    for (let i = 0; i < 60; i++) await usuario({ creado: 91 + i });
    const sinFetch = (() => { throw new Error("no debería enviar nada"); }) as unknown as typeof fetch;
    const tarde = AHORA + 12 * 3_600_000;   // 15:00 UTC
    await sinTemporadasPorCerrar(tarde);
    expect(await tareaProgramada(env, tarde, sinFetch)).toMatchObject({ invitadosBorrados: 50 });
    expect(await tareaProgramada(env, tarde + 15 * 60_000, sinFetch)).toMatchObject({ invitadosBorrados: 10 });
  });

  it("lo hace la tarea programada", async () => {
    await usuario({ creado: 91, actividad: 91 });
    await sinTemporadasPorCerrar(AHORA);
    const sinFetch = (() => { throw new Error("no debería enviar nada"); }) as unknown as typeof fetch;
    expect(await tareaProgramada(env, AHORA, sinFetch)).toMatchObject({ invitadosBorrados: 1 });
  });
});
