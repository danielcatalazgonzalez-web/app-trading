import type { SetupDespues } from "@app/nucleo";
import { z } from "zod";
import { leerJsonGz } from "./almacen";
import { comprobarLimiteInvitado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SETUP, json, leerJson } from "./http";
import { cerrarExamen } from "./examenes";
import { datosDeSesion } from "./setups";

export const DECISIONES: Record<1 | 2, readonly string[]> = {
  1: ["entraria", "no_entraria", "dudo"],
  2: ["compra", "venta", "no_operar"],
};
export const MAX_POR_MINUTO = 30;
export const MAX_POR_DIA = 500;

const PeticionRespuesta = z.strictObject({
  sesion: z.uuid(),
  setup: z.string().regex(ID_SETUP),
  decision: z.string().max(20),
});

async function comprobarLimites(db: D1Database, usuarioId: string): Promise<void> {
  const ahora = Date.now();
  const desde = (ms: number) => new Date(ahora - ms).toISOString();
  const [minuto, dia] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n, MIN(creada) AS primera FROM respuestas WHERE usuario = ? AND creada > ?")
      .bind(usuarioId, desde(60_000)).first<{ n: number; primera: string | null }>(),
    db.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ? AND creada > ?")
      .bind(usuarioId, desde(86_400_000)).first<{ n: number }>(),
  ]);
  if ((minuto?.n ?? 0) >= MAX_POR_MINUTO) {
    // Lo justo hasta que la más antigua de la ventana cumpla un minuto: la app espera en silencio y reenvía.
    const espera = Math.max(1, Math.ceil((Date.parse(minuto!.primera!) + 60_000 - ahora) / 1000));
    throw new ErrorHttp(429, "limite_minuto", "Demasiadas respuestas seguidas; espera un momento", { "Retry-After": String(espera) });
  }
  if ((dia?.n ?? 0) >= MAX_POR_DIA) {
    throw new ErrorHttp(429, "limite_dia", "Has llegado al máximo de 500 setups de hoy", { "Retry-After": "3600" });
  }
}

/** Guarda la respuesta (definitiva) y solo entonces devuelve el «después» con los resultados. */
export async function responder(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionRespuesta.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const { sesion, setup, decision } = datos.data;
  const datosSesion = await datosDeSesion(env.DB, usuario, sesion, setup);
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
    // devuelve lo guardado y el resultado, que ya se reveló la primera vez. La sesión es suya (datosDeSesion).
    const previa = await env.DB.prepare("SELECT decision FROM respuestas WHERE sesion = ? AND setup = ?")
      .bind(sesion, setup).first<{ decision: string }>();
    return json({ error: "Este setup ya está respondido", codigo: "respondido", decision: previa?.decision, despues: resultado }, 409);
  }
  return json(resultado, 201);
}
