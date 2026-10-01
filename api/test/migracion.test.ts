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
