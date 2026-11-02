import type { SetupDespues } from "@app/nucleo";
import { z } from "zod";
import { leerJsonGz } from "./almacen";
import { comprobarLimiteInvitado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SETUP, json, leerJson } from "./http";
import { cerrarExamen } from "./examenes";
import { responderDiario } from "./diario";
import { responderReto } from "./fondeo-jugar";
import { responderSemanal } from "./semanal";
import { responderDuelo } from "./duelos";
import { comprobarLimites } from "./limites";
import { puntuarPendientes } from "./puntuacion";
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
  await comprobarLimites(env.DB, usuario.id);
  await comprobarLimiteInvitado(env.DB, usuario);
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const resultado = { ...despues, direccion };   // la dirección de la estrategia: en el nivel 2 la app la explica
  const guardada = await env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, sesion, setup, nivel, decision, despues.compra.r, despues.venta.r, new Date().toISOString()).run();
  if (examen) {
    // En un examen no sale nada del resultado hasta cerrarlo, ni siquiera al repetir la respuesta.
    if (guardada.meta.changes === 0) return json({ error: "Este setup ya está respondido", codigo: "respondido" }, 409);
    if (datosSesion.respondidas + 1 >= datosSesion.total) await cerrarExamen(env.DB, datosSesion);
    return json({ ok: true }, 201);
  }
  if (guardada.meta.changes === 0) {
    // Ya estaba respondido (p. ej. la app reintenta tras perder el 201): la respuesta no cambia, pero se
    // devuelve lo guardado y el resultado, que ya se reveló la primera vez, con sus puntos (no puntúa otra vez).
    // La sesión es suya (datosDeSesion).
    const previa = await env.DB.prepare("SELECT decision, puntos FROM respuestas WHERE sesion = ? AND setup = ?")
      .bind(sesion, setup).first<{ decision: string; puntos: number | null }>();
    return json({ error: "Este setup ya está respondido", codigo: "respondido", decision: previa?.decision, despues: resultado,
                  puntos: previa?.puntos ?? null }, 409);
  }
  // Entrenar no puntúa (spec del 2026-10-29, §4.6): la deja en «no puntúa» y resuelve lo pendiente, sin enseñar el cambio
  await puntuarPendientes(env.DB, usuario, Date.now());
  return json(resultado, 201);
}
