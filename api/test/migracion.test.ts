import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { decodificarSub, token } from "./ayudas";

it("sesiones admite examen y las columnas nuevas; usuarios tiene preferencias y versión de progreso", async () => {
  const t = await token({ proveedor: "google.com" });
  const sub = decodificarSub(t);
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', 1, '{}', ?, 30)")
    .bind(crypto.randomUUID(), sub, new Date().toISOString()).run();
  const fila = await env.DB.prepare(
    "SELECT estado, completa, progreso_version, mayor_edad, preferencias FROM sesiones JOIN usuarios ON usuarios.id = sesiones.usuario WHERE usuario = ?",
  ).bind(sub).first();
  expect(fila).toEqual({ estado: "en_curso", completa: 0, progreso_version: 0, mayor_edad: null, preferencias: null });
  await expect(env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'otro', 1, '{}', ?)")
    .bind(crypto.randomUUID(), sub, new Date().toISOString()).run()).rejects.toThrow();
});

it("los índices nuevos existen", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  const nombres = results.map((r) => r.name);
  for (const i of ["sesiones_usuario_fecha", "sesiones_usuario_tipo_estado", "sesiones_posicion", "respuestas_usuario_setup", "setups_activo_azar"]) {
    expect(nombres).toContain(i);
  }
});

it("hito 7: setups con momento y cierre, sesiones de fondeo, retos_fondeo y riesgo en respuestas", async () => {
  const t = await token();
  const sub = decodificarSub(t);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 20)")
    .bind(id, sub, new Date().toISOString()).run();
  await env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
    VALUES (?, ?, 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?)`)
    .bind(id, sub, new Date().toISOString()).run();
  const columnas = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
  expect(await columnas("setups")).toEqual(expect.arrayContaining(["momento", "cierre"]));
  expect(await columnas("respuestas")).toContain("riesgo");
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  expect(results.map((r) => r.name)).toContain("setups_fondeo");
});
