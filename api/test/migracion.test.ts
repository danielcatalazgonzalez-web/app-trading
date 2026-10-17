import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { SQL_INSERTAR_SETUP, valoresFila } from "../src/catalogo";
import { decodificarSub, fila, idPrueba, token } from "./ayudas";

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

it("hito 6: la 0005 conserva sesiones, respuestas y retos de fondeo, y admite el tipo diario", async () => {
  // de vuelta a como estaba tras la 0004: fuera todas las tablas y se aplican las cuatro primeras
  const { results: tablas } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = true"), ...tablas.map((t) => env.DB.prepare(`DROP TABLE "${t.name}"`))]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.filter((m) => m.name < "0005"));
  const ahora = new Date().toISOString();
  const examen = crypto.randomUUID();
  const fondeo = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('u1', 0, ?)").bind(ahora),
    env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(fila(1))),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'examen', 1, '{}', ?, 1)").bind(examen, ahora),
    env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(examen, idPrueba(1)),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES ('u1', ?, ?, 1, 'entraria', 1, -1, ?)")
      .bind(examen, idPrueba(1), ahora),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'fondeo', 1, '{}', ?, 20)").bind(fondeo, ahora),
    env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
      VALUES (?, 'u1', 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?)`).bind(fondeo, ahora),
  ]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  const cuenta = async (tabla: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).first<{ n: number }>())!.n;
  expect([await cuenta("sesiones"), await cuenta("sesion_setups"), await cuenta("respuestas"), await cuenta("retos_fondeo")]).toEqual([2, 1, 1, 1]);
  const diario = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'diario', 1, ?, ?, 5)")
      .bind(diario, JSON.stringify({ fecha: "2026-10-12" }), ahora),
    env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion) VALUES ('u1', '2026-10-12', ?)").bind(diario),
  ]);
  const columnas = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
  expect(await columnas("retos_diarios")).toEqual(["fecha", "numero", "intento", "creado"]);
  expect(await columnas("retos_diarios_setups")).toEqual(["fecha", "orden", "setup"]);
  expect(await columnas("reserva_diario")).toEqual(["setup", "activo", "momento", "estado"]);
  expect(await columnas("diarios_jugados")).toEqual(["usuario", "fecha", "sesion", "completado"]);
  expect(await columnas("suscripciones_push")).toEqual(["endpoint", "usuario", "p256dh", "auth", "zona", "hora_aviso", "recordatorio",
    "proximo_aviso", "proximo_recordatorio", "envios_fecha", "envios", "creada"]);
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  for (const i of ["sesiones_usuario_fecha", "sesiones_usuario_tipo_estado", "sesiones_posicion", "retos_fondeo_abierto", "reserva_diario_cola",
                   "suscripciones_aviso", "suscripciones_recordatorio"]) expect(results.map((r) => r.name)).toContain(i);
});

it("hito 6: índices para lo que se consulta en cada partida (las estadísticas de un setup y lo jugado por sesión)", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  expect(results.map((r) => r.name)).toEqual(expect.arrayContaining(["respuestas_setup", "diarios_jugados_sesion"]));
});
