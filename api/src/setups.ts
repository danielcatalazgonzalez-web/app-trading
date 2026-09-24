import type { SetupAntes } from "@app/nucleo";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SESION, ID_SETUP, json } from "./http";

/** Nivel de la sesión si es del usuario y contiene el setup; si no, 404 (sin revelar cuál de las dos falla). */
export async function nivelDeSesion(db: D1Database, usuario: Usuario, sesion: string, setup: string): Promise<1 | 2> {
  if (!ID_SESION.test(sesion) || !ID_SETUP.test(setup)) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const fila = await db.prepare(
    "SELECT s.nivel AS nivel FROM sesiones s JOIN sesion_setups ss ON ss.sesion = s.id WHERE s.id = ? AND s.usuario = ? AND ss.setup = ?",
  ).bind(sesion, usuario.id, setup).first<{ nivel: 1 | 2 }>();
  if (!fila) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return fila.nivel;
}

export async function entregarAntes(env: Env, usuario: Usuario, sesion: string, setup: string): Promise<Response> {
  const nivel = await nivelDeSesion(env.DB, usuario, sesion, setup);
  const doc = await leerJsonGz<SetupAntes>(env.SETUPS, `antes/${setup}.json.gz`);
  if (nivel === 2) delete doc.direccion;   // en «Dirección» el usuario elige el lado sin pista
  return json(doc);
}
