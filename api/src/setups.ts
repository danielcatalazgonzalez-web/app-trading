import type { SetupAntes } from "@app/nucleo";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SESION, ID_SETUP, json } from "./http";

/** Versión gratuita: setups descargados sin responder como mucho (lo que se puede usar sin conexión). */
export const MAX_DESCARGADOS = 5;

export interface DatosSetupSesion {
  nivel: 1 | 2;
  orden: number;
  respondidas: number;
  direccion: "compra" | "venta";
}

/** Datos del setup en la sesión si es del usuario y lo contiene; si no, 404 (sin revelar cuál de las dos falla). */
export async function datosDeSesion(db: D1Database, usuario: Usuario, sesion: string, setup: string): Promise<DatosSetupSesion> {
  if (!ID_SESION.test(sesion) || !ID_SETUP.test(setup)) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const fila = await db.prepare(
    `SELECT s.nivel AS nivel, ss.orden AS orden, st.direccion AS direccion,
            (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = s.id) AS respondidas
     FROM sesiones s
     JOIN sesion_setups ss ON ss.sesion = s.id
     JOIN setups st ON st.id = ss.setup
     WHERE s.id = ? AND s.usuario = ? AND ss.setup = ?`,
  ).bind(sesion, usuario.id, setup).first<DatosSetupSesion>();
  if (!fila) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return fila;
}

export async function entregarAntes(env: Env, usuario: Usuario, sesion: string, setup: string): Promise<Response> {
  const datos = await datosDeSesion(env.DB, usuario, sesion, setup);
  if (datos.orden >= datos.respondidas + MAX_DESCARGADOS) {
    throw new ErrorHttp(403, "limite_descargas", "Responde los setups que ya tienes antes de descargar más");
  }
  const doc = await leerJsonGz<SetupAntes>(env.SETUPS, `antes/${setup}.json.gz`);
  if (datos.nivel === 2) delete doc.direccion;   // en «Dirección» el usuario elige el lado sin pista
  return json(doc);
}
