import { type SetupDespues, TIPOS_QUE_PUNTUAN } from "@app/nucleo";
import { z } from "zod";
import { leerJsonGz } from "./almacen";
import { bajoTopeInvitado, comprobarLimiteInvitado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SETUP, json, leerJson } from "./http";
import { cerrarExamen } from "./examenes";
import { responderDiario } from "./diario";
import { responderReto } from "./fondeo-jugar";
import { responderSemanal } from "./semanal";
import { responderDuelo } from "./duelos";
import { bajoLosTopes, errorDeTope } from "./limites";
import { puntuarPendientes } from "./puntuacion";
import { noReservadoEnOtras, reservadosEnOtras } from "./sesiones";
import { datosDeSesion } from "./setups";

export const DECISIONES: Record<1 | 2, readonly string[]> = {
  1: ["entraria", "no_entraria", "dudo"],
  2: ["compra", "venta", "no_operar"],
};
export { MAX_POR_DIA, MAX_POR_MINUTO } from "./limites";

const PeticionRespuesta = z.strictObject({
  sesion: z.uuid(),
  setup: z.string().regex(ID_SETUP),
  decision: z.string().max(20),
  riesgo: z.number().optional(),   // solo en el reto de fondeo
});

/** Guarda la respuesta (definitiva) y solo entonces devuelve el «después» con los resultados. */
export async function responder(request: Request, env: Env, usuario: Usuario, hacerFetch: typeof fetch = (r, i) => fetch(r, i)): Promise<Response> {
  const datos = PeticionRespuesta.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const { sesion, setup, decision, riesgo } = datos.data;
  const datosSesion = await datosDeSesion(env.DB, usuario, sesion, setup);
  if (datosSesion.tipo === "fondeo") return responderReto(env, usuario, datosSesion, setup, decision, riesgo);
  if (riesgo !== undefined) throw new ErrorHttp(400, "peticion", "El riesgo solo vale en el reto de fondeo");
  if (datosSesion.tipo === "diario") return responderDiario(env, usuario, datosSesion, setup, decision);
  if (datosSesion.tipo === "semanal") return responderSemanal(env, usuario, datosSesion, setup, decision);
  if (datosSesion.tipo === "duelo") return responderDuelo(env, usuario, datosSesion, setup, decision, hacerFetch);
  const { nivel, direccion } = datosSesion;
  if (!DECISIONES[nivel].includes(decision)) throw new ErrorHttp(400, "peticion", "Decisión no válida para este nivel");
  const examen = datosSesion.tipo === "examen";
  if (examen && datosSesion.estado === "terminada") throw new ErrorHttp(409, "examen_cerrado", "Este examen ya está cerrado");
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const resultado = { ...despues, direccion };   // la dirección de la estrategia: en el nivel 2 la app la explica
  const ahora = Date.now();
  // los topes (por minuto, por día y del invitado), dentro del propio INSERT: con varias a la vez no se pasan (§3.2.5)
  const topes = bajoLosTopes(usuario.id, ahora);
  const invitado = bajoTopeInvitado(usuario);
  // y Entrenar no enseña lo que otro modo abierto (examen, reto o duelo) tiene reservado (auditoría del 2026-11-04,
  // §3.2.1), mirado también dentro del INSERT
  const libre = examen ? { sql: "1", valores: [] } : noReservadoEnOtras(usuario.id, setup, sesion);
  // la de Entrenar se guarda ya en «no puntúa» (0): se revela en el acto y nunca puntúa (spec del 2026-10-29, §4.6), y
  // así no entra y sale del índice de pendientes, que eran 3 escrituras más (simulación de carga del 2026-12-07); la del
  // examen queda pendiente (nula) hasta cerrarlo
  const puntua = (TIPOS_QUE_PUNTUAN as readonly string[]).includes(datosSesion.tipo) ? "NULL" : "0";
  const insertar = env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada, puntua)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ${puntua} WHERE ${topes.sql} AND ${invitado.sql} AND ${libre.sql}
     ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, sesion, setup, nivel, decision, despues.compra.r, despues.venta.r, new Date(ahora).toISOString(),
         ...topes.valores, ...invitado.valores, ...libre.valores);
  // en el examen, las respondidas se cuentan en el mismo lote, después de guardar: si las dos últimas llegan a la vez,
  // alguna de las dos lo cierra (auditoría del 2026-11-04, §3.2.6)
  const [guardada, hechas] = examen
    ? await env.DB.batch<{ n: number }>([insertar, env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(sesion)])
    : [await insertar.run(), null];
  if (guardada.meta.changes === 0) {
    const previa = await env.DB.prepare("SELECT decision, puntos FROM respuestas WHERE sesion = ? AND setup = ?")
      .bind(sesion, setup).first<{ decision: string; puntos: number | null }>();
    if (!previa) {   // no estaba respondido: no lo guardó la reserva de otro modo o un tope
      if (!examen && (await reservadosEnOtras(env.DB, usuario.id, [setup], [sesion])).size > 0) {
        throw new ErrorHttp(409, "reservado", "Este setup está en tu examen, reto o duelo abierto: lo verás allí");
      }
      await comprobarLimiteInvitado(env.DB, usuario);
      return errorDeTope(env.DB, usuario.id);
    }
    // En un examen no sale nada del resultado hasta cerrarlo, ni siquiera al repetir la respuesta.
    if (examen) return json({ error: "Este setup ya está respondido", codigo: "respondido" }, 409);
    // Ya estaba respondido (p. ej. la app reintenta tras perder el 201): la respuesta no cambia, pero se
    // devuelve lo guardado y el resultado, que ya se reveló la primera vez, con sus puntos (no puntúa otra vez).
    // La sesión es suya (datosDeSesion).
    return json({ error: "Este setup ya está respondido", codigo: "respondido", decision: previa.decision, despues: resultado,
                  puntos: previa.puntos ?? null }, 409);
  }
  if (examen) {
    if ((hechas?.results[0]?.n ?? 0) >= datosSesion.total) await cerrarExamen(env.DB, datosSesion);
    return json({ ok: true }, 201);
  }
  // Entrenar no puntúa (spec del 2026-10-29, §4.6): ya se guardó en «no puntúa»; resuelve lo pendiente de otros modos,
  // sin enseñar el cambio
  await puntuarPendientes(env.DB, usuario, ahora);
  return json(resultado, 201);
}
