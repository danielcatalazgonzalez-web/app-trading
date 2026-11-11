import type { SetupAntes } from "@app/nucleo";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { filaDeReto } from "./fondeo";
import { ErrorHttp, ID_SESION, ID_SETUP, json, noEncontradoPorRegla } from "./http";
import { reservadosEnOtras } from "./sesiones";

/** Versión gratuita: setups descargados sin responder como mucho (lo que se puede usar sin conexión). */
export const MAX_DESCARGADOS = 5;

export interface DatosSetupSesion {
  id: string;
  usuario: string;
  tipo: "entrenamiento" | "examen" | "fondeo" | "diario" | "semanal" | "duelo";
  estado: "en_curso" | "terminada";
  tamano: number;
  revision: string | null;
  total: number;                    // setups de la sesión
  nivel: 1 | 2;
  orden: number;
  respondidas: number;
  direccion: "compra" | "venta";
}

/** Datos del setup en la sesión si es del usuario y lo contiene; si no, 404 (sin revelar cuál de las dos falla). */
export async function datosDeSesion(db: D1Database, usuario: Usuario, sesion: string, setup: string): Promise<DatosSetupSesion> {
  if (!ID_SESION.test(sesion) || !ID_SETUP.test(setup)) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const fila = await db.prepare(
    `SELECT s.id AS id, s.usuario AS usuario, s.tipo AS tipo, s.estado AS estado, s.tamano AS tamano, s.revision AS revision,
            s.nivel AS nivel, ss.orden AS orden, st.direccion AS direccion,
            (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = s.id) AS respondidas,
            (SELECT COUNT(*) FROM sesion_setups x WHERE x.sesion = s.id) AS total
     FROM sesiones s
     JOIN sesion_setups ss ON ss.sesion = s.id
     JOIN setups st ON st.id = ss.setup
     WHERE s.id = ? AND s.usuario = ? AND ss.setup = ?`,
  ).bind(sesion, usuario.id, setup).first<DatosSetupSesion>();
  if (!fila) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return fila;
}

/**
 * En un examen, que va por fecha: si queda sin contestar un setup anterior del mismo activo. El gráfico de este (hasta D1)
 * enseñaría cómo acabó aquel, así que su «antes» espera.
 */
async function anteriorSinContestar(db: D1Database, sesion: string, setup: string, orden: number): Promise<boolean> {
  const fila = await db.prepare(
    `SELECT 1 AS si FROM sesion_setups ss JOIN setups st ON st.id = ss.setup
     WHERE ss.sesion = ?1 AND ss.orden < ?2 AND st.activo = (SELECT activo FROM setups WHERE id = ?3)
       AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = ss.sesion AND r.setup = ss.setup) LIMIT 1`,
  ).bind(sesion, orden, setup).first();
  return fila !== null;
}

export async function entregarAntes(env: Env, usuario: Usuario, sesion: string, setup: string): Promise<Response> {
  const datos = await datosDeSesion(env.DB, usuario, sesion, setup);
  if (datos.tipo === "fondeo") {
    // en el reto, solo el que toca (con el reto abierto) o uno ya respondido: el de más adelante enseñaría en su
    // gráfico cómo acabó el actual (spec del hito 7, §6)
    const f = await filaDeReto(env.DB, sesion);
    if (!f || !(datos.orden < f.respondidos || (datos.orden === f.respondidos && f.motivo === null))) {
      throw new ErrorHttp(404, "no_encontrado", "No encontrado");
    }
  } else if (datos.orden >= datos.respondidas + MAX_DESCARGADOS) {
    throw new ErrorHttp(403, "limite_descargas", "Responde los setups que ya tienes antes de descargar más");
  } else if (datos.tipo === "entrenamiento" && (await reservadosEnOtras(env.DB, usuario.id, [setup], [sesion])).size > 0) {
    // reservado en un examen, un reto o un duelo abiertos: contestarlo aquí lo revelaría (auditoría del 2026-11-04,
    // §3.2.1). Con 404 la app lo salta, como un setup que ya no existe.
    throw noEncontradoPorRegla();
  } else if (datos.tipo === "examen" && await anteriorSinContestar(env.DB, sesion, setup, datos.orden)) {
    // con su propio código: la app espera a enviar esa respuesta (o lo salta si aquel ya no se va a contestar) y no lo
    // confunde con el tope de descargas, que da la sesión por atascada
    throw new ErrorHttp(403, "espera_anterior", "Responde antes el setup anterior de este activo");
  }
  const doc = await leerJsonGz<SetupAntes>(env.SETUPS, `antes/${setup}.json.gz`);
  if (datos.nivel === 2) delete doc.direccion;   // en «Dirección» el usuario elige el lado sin pista
  return json(doc);
}
