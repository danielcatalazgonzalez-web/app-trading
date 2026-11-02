/**
 * Avisos del reto diario (spec del hito 6, §7 y §8): las suscripciones push de cada dispositivo y la tarea programada
 * cada 15 minutos, que prepara los retos, manda el aviso a la hora elegida y el recordatorio de las 20:00 (solo con
 * racha de 2 o más y sin haber jugado hoy), como mucho 2 al día por suscripción y de 50 en 50 por tipo.
 */
import {
  HORA_RECORDATORIO, MAX_AVISOS_DIA, fechaLocal, fechaUtc, numeroReto, proximoInstante, racha, sumarDias, zonaValida,
} from "@app/nucleo";
import { z } from "zod";
import type { Usuario } from "./auth";
import { prepararHasta } from "./diario";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";
import { borrarInvitadosInactivos } from "./limpieza";
import { cerrarTemporada } from "./torneo";
import { cerrarTemporadaRango } from "./temporadas";
import { cerrarSemanal, prepararSemanal, puntuarSemanal, semanaDe, semanasPorCerrar } from "./semanal";
import { caducarDuelos } from "./duelos";
import { medallasCompetitivo } from "./medallas";
import { type Aviso, deB64u, endpointValido, enviarAviso } from "./push";

export const LOTE_AVISOS = 50;
export const MAX_SUSCRIPCIONES = 5;
const DIAS_PREPARADOS = 7;
const AVISO_RESERVA = 150;   // 30 días de retos: por debajo, aviso en el registro del Worker

/** GET /api/push/clave: la clave pública VAPID (503 si el servidor no tiene claves). */
export async function claveAvisos(env: Env): Promise<Response> {
  if (!env.VAPID_PUBLICA) return json({ error: "Los avisos no están disponibles", codigo: "sin_avisos" }, 503);
  return json({ clave: env.VAPID_PUBLICA });
}

const B64U = /^[A-Za-z0-9_-]+$/;
const PeticionSuscripcion = z.strictObject({
  endpoint: z.string().max(1024),
  keys: z.object({ p256dh: z.string().max(100).regex(B64U), auth: z.string().max(40).regex(B64U) }),
  zona: z.string().max(64),
  horaAviso: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  recordatorio: z.boolean(),
});

/** PUT /api/push/suscripcion: crea o actualiza la del dispositivo y calcula sus próximos envíos; la sexta del usuario sustituye a la más antigua. */
export async function guardarSuscripcion(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionSuscripcion.safeParse(await leerJson(request));
  const bien = datos.success && endpointValido(datos.data.endpoint) && zonaValida(datos.data.zona)
    && clavesValidas(datos.data.keys.p256dh, datos.data.keys.auth);
  if (!bien) throw new ErrorHttp(400, "peticion", "Suscripción no válida");
  const { endpoint, keys, zona, horaAviso, recordatorio } = datos.data;
  const ahora = Date.now();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso, proximo_recordatorio, creada)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (endpoint) DO UPDATE SET usuario = excluded.usuario, p256dh = excluded.p256dh, auth = excluded.auth, zona = excluded.zona,
        hora_aviso = excluded.hora_aviso, recordatorio = excluded.recordatorio, proximo_aviso = excluded.proximo_aviso,
        proximo_recordatorio = excluded.proximo_recordatorio`)
      .bind(endpoint, usuario.id, keys.p256dh, keys.auth, zona, horaAviso, recordatorio ? 1 : 0, proximoInstante(zona, horaAviso, ahora),
            recordatorio ? proximoInstante(zona, HORA_RECORDATORIO, ahora) : null, new Date(ahora).toISOString()),
    env.DB.prepare(`DELETE FROM suscripciones_push WHERE usuario = ?1 AND endpoint NOT IN (
      SELECT endpoint FROM suscripciones_push WHERE usuario = ?1 ORDER BY creada DESC, rowid DESC LIMIT ${MAX_SUSCRIPCIONES})`).bind(usuario.id),
  ]);
  return new Response(null, { status: 204 });
}

/** p256dh: un punto P-256 sin comprimir (65 bytes, 0x04…); auth: 16 bytes. */
function clavesValidas(p256dh: string, auth: string): boolean {
  try {
    const p = deB64u(p256dh);
    return p.length === 65 && p[0] === 4 && deB64u(auth).length === 16;
  } catch {
    return false;
  }
}

const PeticionBorrar = z.strictObject({ endpoint: z.string().max(1024) });

/** DELETE /api/push/suscripcion {endpoint}: la del dispositivo, si es del usuario. */
export async function borrarSuscripcion(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionBorrar.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  await env.DB.prepare("DELETE FROM suscripciones_push WHERE endpoint = ? AND usuario = ?").bind(datos.data.endpoint, usuario.id).run();
  return new Response(null, { status: 204 });
}

interface FilaSuscripcion {
  endpoint: string; usuario: string; p256dh: string; auth: string; zona: string; hora_aviso: string;
  envios_fecha: string | null; envios: number;
}

/** Las suscripciones vencidas de un tipo (de 50 en 50, por orden y sin empates ambiguos entre ejecuciones). */
async function vencidas(env: Env, ahora: number, tipo: "aviso" | "recordatorio"): Promise<FilaSuscripcion[]> {
  const columna = tipo === "aviso" ? "proximo_aviso" : "proximo_recordatorio";
  const { results } = await env.DB.prepare(
    `SELECT endpoint, usuario, p256dh, auth, zona, hora_aviso, envios_fecha, envios FROM suscripciones_push
     WHERE ${tipo === "recordatorio" ? "recordatorio = 1 AND " : ""}${columna} <= ? ORDER BY ${columna}, endpoint LIMIT ${LOTE_AVISOS}`,
  ).bind(ahora).all<FilaSuscripcion>();
  return results;
}

/**
 * Manda un tipo de aviso a esas suscripciones vencidas: la que ya llevó 2 hoy (en su día local) o no cumple `quiere`
 * se salta; la caducada se borra; todas las demás se reprograman con su zona (cambios de hora incluidos).
 */
async function repartir(env: Env, ahora: number, hacerFetch: typeof fetch, tipo: "aviso" | "recordatorio", filas: FilaSuscripcion[],
                        quiere: (s: FilaSuscripcion, hoy: string) => Aviso | null): Promise<{ enviados: number; borradas: number }> {
  const columna = tipo === "aviso" ? "proximo_aviso" : "proximo_recordatorio";
  let enviados = 0;
  const caducadas: string[] = [];
  const reprogramadas: Reprogramada[] = [];
  for (const s of filas) {
    const hoy = fechaLocal(s.zona, ahora);
    const enviosHoy = s.envios_fecha === hoy ? s.envios : 0;
    const siguiente = proximoInstante(s.zona, tipo === "aviso" ? s.hora_aviso : HORA_RECORDATORIO, ahora);
    const aviso = enviosHoy < MAX_AVISOS_DIA ? quiere(s, hoy) : null;
    const resultado = aviso ? await enviarAviso(env, s, aviso, hacerFetch, ahora) : null;
    if (resultado === "caducada") {
      caducadas.push(s.endpoint);
      continue;
    }
    if (resultado === "enviado") enviados++;
    reprogramadas.push({ endpoint: s.endpoint, siguiente, envios: resultado === "enviado" ? enviosHoy + 1 : enviosHoy, hoy });
  }
  const cambios = sentenciasReparto(env.DB, columna, caducadas, reprogramadas);
  if (cambios.length > 0) await env.DB.batch(cambios);
  return { enviados, borradas: caducadas.length };
}

const FILAS_POR_UPDATE = 25;   // 4 parámetros por fila: 100, lo más que admite D1 por consulta

/** Una suscripción que sigue tras el reparto: cuándo le toca el siguiente y los envíos de su día local. */
interface Reprogramada { endpoint: string; siguiente: number; envios: number; hoy: string }

/**
 * Lo que deja el reparto, en pocas sentencias: las caducadas, en un solo DELETE (como mucho LOTE_AVISOS parámetros), y
 * las demás de 25 en 25. Con una sentencia por suscripción eran hasta 51 consultas por tipo, y D1 admite unas 50 por
 * petición en el plan gratuito: el lote fallaba después de mandar los avisos (variante del §3.6 de la auditoría del
 * 2026-10-28).
 */
function sentenciasReparto(db: D1Database, columna: string, caducadas: string[], reprogramadas: Reprogramada[]): D1PreparedStatement[] {
  const sentencias: D1PreparedStatement[] = [];
  if (caducadas.length) {
    sentencias.push(db.prepare(`DELETE FROM suscripciones_push WHERE endpoint IN (${caducadas.map(() => "?").join(", ")})`).bind(...caducadas));
  }
  for (let i = 0; i < reprogramadas.length; i += FILAS_POR_UPDATE) {
    const trozo = reprogramadas.slice(i, i + FILAS_POR_UPDATE);
    sentencias.push(db.prepare(
      `UPDATE suscripciones_push SET ${columna} = v.column2, envios = v.column3, envios_fecha = v.column4
       FROM (VALUES ${trozo.map(() => "(?, ?, ?, ?)").join(", ")}) AS v WHERE suscripciones_push.endpoint = v.column1`,
    ).bind(...trozo.flatMap((r) => [r.endpoint, r.siguiente, r.envios, r.hoy])));
  }
  return sentencias;
}

/** Las fechas con el reto completado de cada uno de esos usuarios (una consulta para todo el lote). */
async function completadosDe(db: D1Database, usuarios: string[]): Promise<Map<string, string[]>> {
  const porUsuario = new Map<string, string[]>();
  if (usuarios.length === 0) return porUsuario;
  const { results } = await db.prepare(
    `SELECT usuario, fecha FROM diarios_jugados WHERE completado IS NOT NULL AND usuario IN (${usuarios.map(() => "?").join(", ")})`,
  ).bind(...usuarios).all<{ usuario: string; fecha: string }>();
  for (const r of results) porUsuario.set(r.usuario, [...(porUsuario.get(r.usuario) ?? []), r.fecha]);
  return porUsuario;
}

/** Un paso de la tarea: si falla, se apunta en el registro y la tarea sigue con los demás. */
async function paso<T>(nombre: string, hacer: () => Promise<T>, siFalla: T): Promise<T> {
  try {
    return await hacer();
  } catch (error) {
    console.error(`Tarea programada: falló «${nombre}»`, error);
    return siFalla;
  }
}

/**
 * La tarea programada (cron cada 15 minutos; en las pruebas, a mano). Cada paso va aparte: si uno falla, los demás
 * siguen. La reserva se cuenta solo cuando acaba de preparar retos. Los invitados inactivos se borran en cada pasada,
 * 50 como mucho (auditoría del 2026-10-28, §3.3): se buscan por un índice de solo invitados, sin recorrer los usuarios.
 */
export async function tareaProgramada(env: Env, ahora: number, hacerFetch: typeof fetch):
    Promise<{ preparados: number; avisos: number; recordatorios: number; borradas: number; invitadosBorrados: number }> {
  const preparados = await paso("preparar los retos",
    () => prepararHasta(env.DB, sumarDias(fechaUtc(ahora), DIAS_PREPARADOS), env.DIARIO_INICIO, ahora), 0);

  const nada = { enviados: 0, borradas: 0 };
  const avisos = await paso("avisos", async () => repartir(env, ahora, hacerFetch, "aviso", await vencidas(env, ahora, "aviso"), (_s, hoy) =>
    ({ titulo: `El reto #${numeroReto(hoy, env.DIARIO_INICIO)} está listo`, cuerpo: "5 setups nuevos. ¿Tú entrarías?", url: "/diario" })), nada);

  // los recordatorios vencidos, una sola vez: con ellos, las rachas de todo el lote y el reparto
  const recordatorios = await paso("recordatorios", async () => {
    const filas = await vencidas(env, ahora, "recordatorio");
    const completados = await completadosDe(env.DB, [...new Set(filas.map((f) => f.usuario))]);
    return repartir(env, ahora, hacerFetch, "recordatorio", filas, (s, hoy) => {
      const fechas = completados.get(s.usuario) ?? [];
      const { actual } = racha(fechas, hoy);
      if (actual < 2 || fechas.includes(hoy)) return null;
      return { titulo: `No pierdas tu racha de ${actual} días`, cuerpo: "Juega el reto de hoy antes de medianoche.", url: "/diario" };
    });
  }, nada);

  if (preparados > 0) {
    await paso("contar la reserva", async () => {
      const libres = (await env.DB.prepare("SELECT COUNT(*) AS n FROM reserva_diario WHERE estado = 'libre' AND uso = 'diario'").first<{ n: number }>())?.n ?? 0;
      if (libres < AVISO_RESERVA) console.warn(`Reserva del reto diario: quedan ${libres} setups libres (unos ${Math.floor(libres / 5)} días)`);
    }, undefined);
  }
  // el torneo semanal (spec del hito 9, §7): el de esta semana listo, los acabados cerrados y sus participantes puntuados por tandas
  await paso("preparar el torneo semanal", () => prepararSemanal(env.DB, semanaDe(ahora).clave), false);
  await paso("cerrar el torneo semanal", async () => {
    for (const semana of await semanasPorCerrar(env.DB, ahora)) await cerrarSemanal(env, semana, ahora);
  }, undefined);
  await paso("puntuar el torneo semanal", () => puntuarSemanal(env.DB, ahora), 0);
  // los duelos que caducaron sin terminar (spec del hito 9, §8)
  await paso("caducar los duelos", () => caducarDuelos(env, ahora), 0);
  // la temporada de rango: guardar y reiniciar una vez por temporada (spec del hito 9, §5.5)
  await paso("cerrar la temporada de rango", () => cerrarTemporadaRango(env.DB, ahora), false);
  // las cuentas del torneo de temporadas ya acabadas (una consulta que no encuentra nada salvo tras el cierre)
  await paso("cerrar la temporada del torneo", () => cerrarTemporada(env.DB, ahora), 0);
  // y, con todas sus cuentas ya cerradas, las medallas de esa temporada del Competitivo (una vez)
  await paso("medallas del Competitivo", () => medallasCompetitivo(env.DB, ahora), false);
  const invitadosBorrados = await paso("borrar invitados inactivos", () => borrarInvitadosInactivos(env, ahora), 0);
  return { preparados, avisos: avisos.enviados, recordatorios: recordatorios.enviados, borradas: avisos.borradas + recordatorios.borradas, invitadosBorrados };
}
