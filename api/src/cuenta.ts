/** Fusión de un invitado en una cuenta y borrado de la cuenta (spec del hito 5, §8.2 y §8.4). */
import { DIAS_RETENCION_APODO, SETUPS_SEMANAL, periodoDe } from "@app/nucleo";
import type { JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { exigirRegistrado } from "./acceso";
import { type Usuario, verificarToken } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";

/** Lo más que puede hacer de la última identificación para borrar la cuenta (Firebase deja quitar el acceso 5 min). */
export const IDENTIFICACION_RECIENTE_S = 270;

const PeticionFusion = z.strictObject({ paseInvitado: z.string().min(10).max(4096) });
const paseNoValido = () => new ErrorHttp(400, "pase_invitado", "El pase del invitado no es válido");

/**
 * Pasa a la cuenta lo jugado por el invitado de este dispositivo: sus respuestas (salvo las de setups que la
 * cuenta ya tenía: cuenta la primera), sus sesiones, sus retos diarios (salvo las fechas que la cuenta ya tenía: gana
 * la cuenta), sus suscripciones de avisos y la edad que confirmó (si la cuenta no la tenía). Después borra al invitado.
 * Todo en una sola transacción. Lo movido no cuenta para los rankings, solo para el historial y Progreso (spec del hito 8, §18): las respuestas llegan como «no
 * puntúa» y los retos diarios, marcados como fusionados, que el total de su semana no suma.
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
  // su fila tiene que seguir siendo de invitado: el pase viejo de una cuenta que ya se registró (vale una hora) no la
  // fusiona en otra
  if (!await env.DB.prepare("SELECT 1 AS si FROM usuarios WHERE id = ? AND anonimo = 1").bind(invitado.id).first()) throw paseNoValido();
  const movidas = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ?1 AND setup NOT IN (SELECT setup FROM respuestas WHERE usuario = ?2)",
  ).bind(invitado.id, usuario.id).first<{ n: number }>();
  await env.DB.batch([
    // el reto diario que jugó con las dos cuentas cuenta una vez en «lo que hicieron todos» (revisión final de la
    // auditoría del 2026-11-04): se resta la respuesta del invitado que se borra justo después. CROSS JOIN: sus
    // respuestas primero y después la sesión de cada una, como en el borrado (sentenciasBorrarUsuarios)
    env.DB.prepare(`UPDATE retos_diarios_setups SET jugadores = jugadores - 1,
                      entraron = entraron - (SELECT COUNT(*) FROM respuestas r WHERE r.usuario = ?1 AND r.setup = retos_diarios_setups.setup
                                                                                AND r.decision = 'entraria')
                    WHERE setup IN (SELECT r.setup FROM respuestas r CROSS JOIN sesiones s ON s.id = r.sesion
                                    WHERE r.usuario = ?1 AND s.tipo = 'diario' AND r.setup IN (SELECT setup FROM respuestas WHERE usuario = ?2))`)
      .bind(invitado.id, usuario.id),
    env.DB.prepare("UPDATE respuestas SET usuario = ?2, puntua = 0 WHERE usuario = ?1 AND setup NOT IN (SELECT setup FROM respuestas WHERE usuario = ?2)")
      .bind(invitado.id, usuario.id),
    env.DB.prepare("DELETE FROM respuestas WHERE usuario = ?").bind(invitado.id),
    env.DB.prepare("UPDATE sesiones SET usuario = ?2 WHERE usuario = ?1").bind(invitado.id, usuario.id),
    env.DB.prepare(`UPDATE diarios_jugados SET usuario = ?2, fusionado = 1
                    WHERE usuario = ?1 AND fecha NOT IN (SELECT fecha FROM diarios_jugados WHERE usuario = ?2)`)
      .bind(invitado.id, usuario.id),
    env.DB.prepare("DELETE FROM diarios_jugados WHERE usuario = ?").bind(invitado.id),
    env.DB.prepare("UPDATE suscripciones_push SET usuario = ?2 WHERE usuario = ?1").bind(invitado.id, usuario.id),
    // los duelos que aceptó como invitado pasan a la cuenta, con sus sesiones (hito 9, §8)
    env.DB.prepare("UPDATE duelos SET rival = ?2 WHERE rival = ?1").bind(invitado.id, usuario.id),
    env.DB.prepare("UPDATE duelos SET para = ?2 WHERE para = ?1").bind(invitado.id, usuario.id),
    // la edad que confirmó el invitado se conserva en la cuenta (si la cuenta ya la tenía, gana la suya)
    env.DB.prepare(`UPDATE usuarios SET progreso_version = progreso_version + 1,
                      mayor_edad = COALESCE(mayor_edad, (SELECT mayor_edad FROM usuarios WHERE id = ?1)) WHERE id = ?2`)
      .bind(invitado.id, usuario.id),
    // medición (spec del hito 11, §7.1): quien entra en su cuenta ya existía, así que la apertura del invitado se
    // descarta; lo demás pasa a la cuenta sin repetir (los índices únicos ignoran el repetido) y nadie cuenta dos veces
    env.DB.prepare("UPDATE OR IGNORE eventos SET usuario = ?2 WHERE usuario = ?1 AND tipo <> 'apertura'").bind(invitado.id, usuario.id),
    env.DB.prepare("DELETE FROM eventos WHERE usuario = ?").bind(invitado.id),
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
  // la app pide volver a identificarse antes (decisión del 2026-10-12); el servidor lo exige también, con su reloj, para
  // que un pase de una sesión abierta no baste (revisión final del 3b). 4,5 min: Firebase deja quitar el acceso 5.
  const segundos = Date.now() / 1000 - (usuario.autenticadoEn ?? 0);
  if (segundos > IDENTIFICACION_RECIENTE_S) {
    throw new ErrorHttp(403, "identificacion_caducada", "Vuelve a confirmar que eres tú para borrar la cuenta");
  }
  await env.DB.batch(sentenciasBorrarUsuario(env, usuario.id, Date.now()));
  return new Response(null, { status: 204 });
}

/** Todo lo de un usuario, en orden de claves ajenas; lo comparten «Borrar mi cuenta» y la limpieza de invitados. */
export function sentenciasBorrarUsuario(env: Env, usuarioId: string, ahora: number): D1PreparedStatement[] {
  return sentenciasBorrarUsuarios(env, [usuarioId], ahora);
}

/**
 * Lo mismo para varios usuarios a la vez (como mucho 100, el tope de parámetros de D1): 24 sentencias en total. Los
 * totales por periodo (spec del hito 8, §7.3): los del periodo en curso en `ahora` (o posterior: el reto diario de
 * mañana ya suma a su semana) se borran; los de periodos cerrados se quedan sin dueño, «Cuenta borrada». La clave de
 * cada periodo va en el texto, no como parámetro, para no pasar de 100: sale de `periodoDe`, nunca de la petición.
 * El apodo de quien lo tenía queda retenido 30 días sin dueño (§6.1), y los que ya tenía retenidos de antes también
 * pierden a su dueño: nadie los recupera. Su fecha va en el texto por lo mismo: sale de `ahora`, nunca de la petición.
 */
export function sentenciasBorrarUsuarios(env: Env, ids: string[], ahora: number, soloInvitados = false): D1PreparedStatement[] {
  const en = `IN (${ids.map(() => "?").join(", ")})`;
  const [mes, semana, temporada] = (["mes", "semana", "temporada"] as const).map((tipo) => periodoDe(tipo, ahora).clave);
  const hasta = new Date(ahora + DIAS_RETENCION_APODO * 86_400_000).toISOString();
  const x = `WITH x(id) AS (VALUES ${ids.map(() => "(?)").join(", ")})`;
  const suyos = "SELECT id FROM x";
  // Con `soloInvitados`, solo las tablas que puede tener un invitado (ni examen, ni apodo, ni puntuación, ni competiciones):
  // la tarea programada los borra con un tercio de las consultas y le queda presupuesto para lo demás (auditoría del
  // 2026-11-04, §3.2.4). test/mantenimiento.test.ts comprueba que no queda nada suyo en ninguna tabla.
  const registrado = (sql: string) => (soloInvitados ? null : sql);
  return [
    // los totales guardados (auditoría del 2026-11-04, §3.3) dejan de contarle, como antes al contar las filas: primero,
    // con sus filas aún ahí
    registrado(`${x} UPDATE ventajas_examen SET n = n - (
       SELECT COUNT(*) FROM sesiones s WHERE s.usuario IN (${suyos}) AND s.tipo = 'examen' AND s.completa = 1 AND s.ventaja IS NOT NULL
         AND s.nivel = ventajas_examen.nivel AND s.tamano = ventajas_examen.tamano AND ROUND(s.ventaja, 2) = ventajas_examen.ventaja)
     WHERE EXISTS (SELECT 1 FROM sesiones s WHERE s.usuario IN (${suyos}) AND s.tipo = 'examen' AND s.completa = 1 AND s.ventaja IS NOT NULL
         AND s.nivel = ventajas_examen.nivel AND s.tamano = ventajas_examen.tamano AND ROUND(s.ventaja, 2) = ventajas_examen.ventaja)`),
    registrado(`${x} UPDATE semanales SET
       participantes = participantes - (SELECT COUNT(*) FROM semanal_participantes p WHERE p.semana = semanales.semana AND p.usuario IN (${suyos}) AND p.contestados > 0),
       terminados = terminados - (SELECT COUNT(*) FROM semanal_participantes p WHERE p.semana = semanales.semana AND p.usuario IN (${suyos}) AND p.contestados >= ${SETUPS_SEMANAL})
     WHERE cerrado IS NULL`),
    // CROSS JOIN: primero sus respuestas (por usuario y setup) y después la sesión de cada una. Sin el índice de
    // respuestas por setup (0017), SQLite prefería empezar por las sesiones del reto diario de todo el mundo
    `${x} UPDATE retos_diarios_setups SET
       jugadores = jugadores - (SELECT COUNT(*) FROM respuestas r CROSS JOIN sesiones s ON s.id = r.sesion
                                WHERE s.tipo = 'diario' AND r.setup = retos_diarios_setups.setup AND r.usuario IN (${suyos})),
       entraron = entraron - (SELECT COUNT(*) FROM respuestas r CROSS JOIN sesiones s ON s.id = r.sesion
                              WHERE s.tipo = 'diario' AND r.setup = retos_diarios_setups.setup AND r.usuario IN (${suyos}) AND r.decision = 'entraria')
     WHERE setup IN (SELECT r.setup FROM respuestas r CROSS JOIN sesiones s ON s.id = r.sesion WHERE s.tipo = 'diario' AND r.usuario IN (${suyos}))`,
    registrado(`UPDATE apodos_retenidos SET dueno = NULL WHERE dueno ${en}`),
    registrado(`INSERT INTO apodos_retenidos (normal, dueno, hasta) SELECT apodo_normal, NULL, '${hasta}' FROM usuarios
     WHERE id ${en} AND apodo_normal IS NOT NULL ON CONFLICT (normal) DO UPDATE SET dueno = NULL, hasta = excluded.hasta`),
    // la caché de clasificaciones lleva su apodo: se rehace sin él (revisión final de la auditoría del 2026-11-04)
    registrado(`DELETE FROM clasificaciones WHERE EXISTS (SELECT 1 FROM usuarios WHERE id ${en})`),
    registrado(`DELETE FROM puntuaciones WHERE usuario ${en}`),
    registrado(`DELETE FROM puntuaciones_dias WHERE usuario ${en}`),
    registrado(`DELETE FROM dias_torneo WHERE usuario ${en}`),
    registrado(`UPDATE aciertos_mes SET usuario = NULL WHERE usuario ${en} AND mes < '${mes}'`),
    registrado(`DELETE FROM aciertos_mes WHERE usuario ${en}`),
    `UPDATE diario_semanas SET usuario = NULL WHERE usuario ${en} AND semana < '${semana}'`,
    `DELETE FROM diario_semanas WHERE usuario ${en}`,
    registrado(`UPDATE torneos_fondeo SET usuario = NULL, sesion = NULL WHERE usuario ${en} AND temporada < '${temporada}'`),
    registrado(`UPDATE temporadas_rango SET usuario = NULL WHERE usuario ${en}`),   // todas son de temporadas cerradas
    // el torneo semanal: en los ya cerrados, «Cuenta borrada» con su puesto; en el abierto, fuera; sus medallas, con la cuenta
    registrado(`UPDATE semanal_participantes SET usuario = NULL, sesion = NULL, puntuado = 1
     WHERE usuario ${en} AND semana IN (SELECT semana FROM semanales WHERE cerrado IS NOT NULL)`),
    registrado(`DELETE FROM semanal_participantes WHERE usuario ${en}`),
    registrado(`DELETE FROM medallas WHERE usuario ${en}`),
    // en sus duelos, «Cuenta borrada» (el otro sigue viendo el suyo), los tres papeles en una sentencia
    `WITH x(id) AS (VALUES ${ids.map(() => "(?)").join(", ")})
     UPDATE duelos SET retador = CASE WHEN retador IN (SELECT id FROM x) THEN NULL ELSE retador END,
       rival = CASE WHEN rival IN (SELECT id FROM x) THEN NULL ELSE rival END, para = CASE WHEN para IN (SELECT id FROM x) THEN NULL ELSE para END
     WHERE retador IN (SELECT id FROM x) OR rival IN (SELECT id FROM x) OR para IN (SELECT id FROM x)`,
    registrado(`DELETE FROM torneos_fondeo WHERE usuario ${en}`),
    registrado(`DELETE FROM retos_fondeo WHERE usuario ${en}`),   // antes que sus sesiones (clave ajena)
    `DELETE FROM diarios_jugados WHERE usuario ${en}`,
    `DELETE FROM suscripciones_push WHERE usuario ${en}`,
    `DELETE FROM eventos WHERE usuario ${en}`,   // medición (spec del hito 11, §7.1)
    `DELETE FROM respuestas WHERE usuario ${en}`,
    `DELETE FROM sesion_setups WHERE sesion IN (SELECT id FROM sesiones WHERE usuario ${en})`,
    `DELETE FROM sesiones WHERE usuario ${en}`,
    `DELETE FROM usuarios WHERE id ${en}`,
  ].filter((sql): sql is string => sql !== null).map((sql) => env.DB.prepare(sql).bind(...ids));
}
