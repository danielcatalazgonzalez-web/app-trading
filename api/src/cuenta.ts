/** Fusión de un invitado en una cuenta y borrado de la cuenta (spec del hito 5, §8.2 y §8.4). */
import type { JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { exigirRegistrado } from "./acceso";
import { type Usuario, verificarToken } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";

const PeticionFusion = z.strictObject({ paseInvitado: z.string().min(10).max(4096) });
const paseNoValido = () => new ErrorHttp(400, "pase_invitado", "El pase del invitado no es válido");

/**
 * Pasa a la cuenta lo jugado por el invitado de este dispositivo: sus respuestas (salvo las de setups que la
 * cuenta ya tenía: cuenta la primera), sus sesiones, sus retos diarios (salvo las fechas que la cuenta ya tenía: gana
 * la cuenta) y sus suscripciones de avisos. Después borra al invitado. Todo en una sola transacción.
 */
export async function fusionar(request: Request, env: Env, usuario: Usuario, claves: JWTVerifyGetKey): Promise<Response> {
  exigirRegistrado(usuario);
  const datos = PeticionFusion.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  let invitado: Usuario;
  try {
    invitado = await verificarToken(datos.data.paseInvitado, env.FIREBASE_PROYECTO, claves);
  } catch {
    throw paseNoValido();
  }
  if (!invitado.anonimo || invitado.id === usuario.id) throw paseNoValido();
  if (!await env.DB.prepare("SELECT 1 AS si FROM usuarios WHERE id = ?").bind(invitado.id).first()) throw paseNoValido();
  const movidas = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ?1 AND setup NOT IN (SELECT setup FROM respuestas WHERE usuario = ?2)",
  ).bind(invitado.id, usuario.id).first<{ n: number }>();
  await env.DB.batch([
    env.DB.prepare("UPDATE respuestas SET usuario = ?2 WHERE usuario = ?1 AND setup NOT IN (SELECT setup FROM respuestas WHERE usuario = ?2)")
      .bind(invitado.id, usuario.id),
    env.DB.prepare("DELETE FROM respuestas WHERE usuario = ?").bind(invitado.id),
    env.DB.prepare("UPDATE sesiones SET usuario = ?2 WHERE usuario = ?1").bind(invitado.id, usuario.id),
    env.DB.prepare("UPDATE diarios_jugados SET usuario = ?2 WHERE usuario = ?1 AND fecha NOT IN (SELECT fecha FROM diarios_jugados WHERE usuario = ?2)")
      .bind(invitado.id, usuario.id),
    env.DB.prepare("DELETE FROM diarios_jugados WHERE usuario = ?").bind(invitado.id),
    env.DB.prepare("UPDATE suscripciones_push SET usuario = ?2 WHERE usuario = ?1").bind(invitado.id, usuario.id),
    env.DB.prepare("UPDATE usuarios SET progreso_version = progreso_version + 1 WHERE id = ?").bind(usuario.id),
    env.DB.prepare("DELETE FROM usuarios WHERE id = ?").bind(invitado.id),
  ]);
  return json({ movidas: movidas?.n ?? 0 });
}

/**
 * Borra al momento todo lo del usuario (derecho de supresión); la cuenta de acceso la borra después la app. Solo para
 * cuentas registradas: el invitado que borrara empezaría otra con 20 setups de prueba (decisión del 2026-10-13).
 */
export async function borrarCuenta(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  await env.DB.batch(sentenciasBorrarUsuario(env, usuario.id));
  return new Response(null, { status: 204 });
}

/** Todo lo de un usuario, en orden de claves ajenas; lo comparten «Borrar mi cuenta» y la limpieza de invitados. */
export function sentenciasBorrarUsuario(env: Env, usuarioId: string): D1PreparedStatement[] {
  return sentenciasBorrarUsuarios(env, [usuarioId]);
}

/** Lo mismo para varios usuarios a la vez (como mucho 100, el tope de parámetros de D1): 7 sentencias en total. */
export function sentenciasBorrarUsuarios(env: Env, ids: string[]): D1PreparedStatement[] {
  const en = `IN (${ids.map(() => "?").join(", ")})`;
  return [
    `DELETE FROM retos_fondeo WHERE usuario ${en}`,   // antes que sus sesiones (clave ajena)
    `DELETE FROM diarios_jugados WHERE usuario ${en}`,
    `DELETE FROM suscripciones_push WHERE usuario ${en}`,
    `DELETE FROM respuestas WHERE usuario ${en}`,
    `DELETE FROM sesion_setups WHERE sesion IN (SELECT id FROM sesiones WHERE usuario ${en})`,
    `DELETE FROM sesiones WHERE usuario ${en}`,
    `DELETE FROM usuarios WHERE id ${en}`,
  ].map((sql) => env.DB.prepare(sql).bind(...ids));
}
