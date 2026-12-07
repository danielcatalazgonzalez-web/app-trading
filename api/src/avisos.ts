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
import { cerrarMetricas } from "./metricas";
import { contarConsultasD1 } from "./presupuesto";
import { type Aviso, avisarUsuarios, deB64u, endpointValido, enviarAviso, horaLocal } from "./push";

export const LOTE_AVISOS = 50;
export const MAX_SUSCRIPCIONES = 5;
const DIAS_PREPARADOS = 7;
const AVISO_RESERVA = 150;   // 30 días de retos: por debajo, aviso en el registro del Worker
/** Las consultas de una pasada: D1 admite unas 50 por ejecución en el plan gratuito; esto deja margen. */
export const PRESUPUESTO_PASADA = 45;
/** Retos diarios preparados por pasada, como mucho: al publicar faltan 9, y cada uno cuesta unas 9 consultas (arnés G). */
export const RETOS_POR_PASADA = 2;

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
  // Una suscripción que ya existe solo cambia de dueño si llega con sus mismas claves (el mismo navegador que entra con otra
  // cuenta): con solo conocer la URL ya no se la queda nadie (auditoría del 2026-11-04, §3.1.3). Si no, no cambia nada.
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso, proximo_recordatorio, creada)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (endpoint) DO UPDATE SET usuario = excluded.usuario, p256dh = excluded.p256dh, auth = excluded.auth, zona = excluded.zona,
        hora_aviso = excluded.hora_aviso, recordatorio = excluded.recordatorio, proximo_aviso = excluded.proximo_aviso,
        proximo_recordatorio = excluded.proximo_recordatorio
      WHERE suscripciones_push.usuario = excluded.usuario
         OR (suscripciones_push.p256dh = excluded.p256dh AND suscripciones_push.auth = excluded.auth)`)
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
 * siguen. La reserva se cuenta solo cuando acaba de preparar retos. Toda la pasada va con un presupuesto de consultas
 * (auditoría del 2026-11-04, §3.2.4 y §3.3.4): los retos, de 2 en 2; y del mantenimiento, todos los pasos que quepan,
 * cada uno con lo más que puede gastar. Los invitados se borran de 50 en 50 (auditoría del 2026-10-28, §3.3), buscados
 * por un índice de solo invitados, sin recorrer los usuarios.
 */
export async function tareaProgramada(entorno: Env, ahora: number, hacerFetch: typeof fetch):
    Promise<{ preparados: number; avisos: number; recordatorios: number; borradas: number; invitadosBorrados: number }> {
  const medido = contarConsultasD1(entorno.DB);
  const env: Env = { ...entorno, DB: medido.db };
  const preparados = await paso("preparar los retos",
    () => prepararHasta(env.DB, env.SETUPS, sumarDias(fechaUtc(ahora), DIAS_PREPARADOS), env.DIARIO_INICIO, ahora, RETOS_POR_PASADA), 0);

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
  // El mantenimiento, con lo que quede del presupuesto. Antes corría solo el primer paso con trabajo, y uno que no acababa
  // nunca (los avisos del torneo con miles de participantes) dejaba sin correr el borrado de invitados (90 días) y de
  // eventos (30 días), que promete la política de privacidad (auditoría del 2026-11-04, §3.2.4, arnés I). Ahora corren en
  // cada pasada todos los que caben, cada uno con lo más que puede gastar (medido en test/mantenimiento.test.ts); lo que
  // no cabe sale en la siguiente. Primero, esos dos borrados; lo que no tiene trabajo cuesta una o dos consultas.
  let invitadosBorrados = 0;
  const mantenimiento: [string, number, () => Promise<number | boolean>][] = [
    ["borrar invitados inactivos", COSTE.invitados, async () => (invitadosBorrados = await borrarInvitadosInactivos(env, ahora))],
    // la medición (spec del hito 11, §7.2): un día cerrado por pasada o, sin días por cerrar, los eventos de más de 30 días
    ["cerrar las métricas", COSTE.metricas, () => cerrarMetricas(env.DB, ahora)],
    // la caché de clasificaciones de más de un día: las de periodos pasados no se vuelven a pedir y guardaban apodos de
    // cuentas ya borradas (revisión final de la auditoría del 2026-11-04)
    ["vaciar las clasificaciones viejas", COSTE.clasificaciones, async () => (await env.DB.prepare("DELETE FROM clasificaciones WHERE generada < ?")
      .bind(new Date(ahora - 86_400_000).toISOString()).run()).meta.changes > 0],
    // la temporada de rango: guardar y reiniciar, una vez por temporada (§5.5)
    ["cerrar la temporada de rango", COSTE.temporadaRango, () => cerrarTemporadaRango(env.DB, ahora)],
    // las cuentas del Competitivo de temporadas ya acabadas y, con todas cerradas, sus medallas (una vez)
    ["cerrar la temporada del torneo", COSTE.temporadaTorneo, () => cerrarTemporada(env.DB, ahora)],
    ["medallas del Competitivo", COSTE.medallas, () => medallasCompetitivo(env.DB, ahora)],
    // el torneo semanal (§7): el de esta semana listo; los acabados, cerrados de uno en uno; sus participantes, puntuados y avisados
    ["preparar el torneo semanal", COSTE.prepararSemanal, async () => {
      const semana = semanaDe(ahora).clave;
      if (await env.DB.prepare("SELECT 1 FROM semanales WHERE semana = ?").bind(semana).first()) return false;
      return prepararSemanal(env.DB, env.SETUPS, semana);
    }],
    ["cerrar el torneo semanal", COSTE.cerrarSemanal, async () => {
      // uno que falle no frena a los siguientes; cerrado uno, el resto en la siguiente pasada
      for (const semana of await semanasPorCerrar(env.DB, ahora)) {
        if (await paso(`cerrar el torneo semanal ${semana}`, () => cerrarSemanal(env, semana, ahora), false)) return true;
      }
      return false;
    }],
    ["avisar del torneo semanal", COSTE.avisarSemanal, () => avisarSemanal(env, ahora, hacerFetch)],
    // los duelos que caducaron sin terminar (§8)
    ["caducar los duelos", COSTE.duelos, () => caducarDuelos(env, ahora, DUELOS_POR_PASADA)],
    // lo último: cada uno puntúa también al entrar en la app, y la tarea recoge a los que no vuelven
    ["puntuar el torneo semanal", COSTE.puntuarSemanal,
     () => puntuarSemanal(env.DB, ahora, PUNTUAR_POR_PASADA, () => medido.consultas() + COSTE.puntuarOtroSemanal <= PRESUPUESTO_PASADA)],
  ];
  for (const [nombre, coste, hacer] of mantenimiento) {
    if (medido.consultas() + coste <= PRESUPUESTO_PASADA) await paso(nombre, hacer, 0);
  }
  return { preparados, avisos: avisos.enviados, recordatorios: recordatorios.enviados, borradas: avisos.borradas + recordatorios.borradas, invitadosBorrados };
}

/** Duelos caducados que cierra cada pasada: cada uno cuesta unas 6 consultas. */
const DUELOS_POR_PASADA = 2;
/**
 * Lo más que gasta cada paso del mantenimiento con trabajo de sobra (medido en test/mantenimiento.test.ts, con margen).
 * Preparar el torneo: 7 desde que su lote quema también los descartados por el spread (informe del 2026-12-07, punto 1b).
 */
export const COSTE = {
  invitados: 14, metricas: 6, clasificaciones: 1, temporadaRango: 10, temporadaTorneo: 14, medallas: 8, prepararSemanal: 7, cerrarSemanal: 14,
  avisarSemanal: 10, duelos: 14, puntuarSemanal: 24, puntuarOtroSemanal: 16,   // cada participante más: 12 medidas, con margen
} as const;
/** Participantes del torneo semanal que puede puntuar una pasada, si les llega el presupuesto. */
const PUNTUAR_POR_PASADA = 4;

/** De día en la zona de la suscripción (de 9 a 22): los avisos del torneo no salen de madrugada. */
const DE_DIA = { desde: 9, hasta: 22 };

/**
 * Los avisos de los resultados del torneo (spec del hito 9, §12): a quien contestó algo de un torneo ya cerrado, 10 por
 * pasada, cuando en alguna de sus suscripciones es de día; quien no tiene ninguna queda avisado sin más. Cada uno, una
 * sola vez, haya salido el aviso o no (manda el máximo de 2 al día). Devuelve cuántos ha dado por avisados.
 */
export async function avisarSemanal(env: Env, ahora: number, hacerFetch: typeof fetch, lote = 10): Promise<number> {
  // se miran 50: los que esperan a que sea de día en su zona no tapan a los demás
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.usuario, p.semana FROM semanal_participantes p JOIN semanales w ON w.semana = p.semana
     WHERE p.avisado = 0 AND w.cerrado IS NOT NULL AND p.contestados > 0 AND p.usuario IS NOT NULL ORDER BY p.id LIMIT 50`,
  ).all<{ id: number; usuario: string; semana: string }>();
  if (results.length === 0) return 0;
  const { results: zonas } = await env.DB.prepare(
    `SELECT usuario, zona FROM suscripciones_push WHERE usuario IN (${results.map(() => "?").join(", ")})`,
  ).bind(...results.map((p) => p.usuario)).all<{ usuario: string; zona: string }>();
  const deDia = (zona: string) => {
    const hora = horaLocal(zona, ahora);
    return hora >= DE_DIA.desde && hora < DE_DIA.hasta;
  };
  const listos = results.filter((p) => {
    const suyas = zonas.filter((z) => z.usuario === p.usuario);
    return suyas.length === 0 || suyas.some((z) => deDia(z.zona));
  }).slice(0, lote);
  if (listos.length === 0) return 0;
  for (const semana of new Set(listos.map((p) => p.semana))) {
    await avisarUsuarios(env, listos.filter((p) => p.semana === semana).map((p) => p.usuario),
      { titulo: "Ya están los resultados del torneo", cuerpo: "Mira tu puesto y tus puntos.", url: `/competir/semanal/${semana}` }, ahora, hacerFetch);
  }
  await env.DB.prepare(`UPDATE semanal_participantes SET avisado = 1 WHERE id IN (${listos.map(() => "?").join(", ")})`)
    .bind(...listos.map((p) => p.id)).run();
  return listos.length;
}
