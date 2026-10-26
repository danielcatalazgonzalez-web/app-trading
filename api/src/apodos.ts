/**
 * Apodos y privacidad (spec del hito 8, §6 y §7.1): comprobar si un apodo está libre, elegirlo o cambiarlo, y las dos
 * casillas de «Rankings y privacidad». La forma normalizada es lo que decide quién es quién: el índice único
 * `usuarios_apodo` impide que dos cuentas la compartan y `apodos_retenidos` guarda 30 días el apodo que se deja, para su
 * dueño (que puede recuperarlo cuando le toque cambiar) y, si borró la cuenta, para nadie.
 */
import { DIAS_CAMBIO_APODO, DIAS_RETENCION_APODO, type MotivoApodo, normalizarApodo, validarApodo } from "@app/nucleo";
import { z } from "zod";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";
import { limitar } from "./limites";

const DIA_MS = 86_400_000;
const iso = (instante: number) => new Date(instante).toISOString();

const PeticionApodo = z.strictObject({ apodo: z.string() });
const PeticionPrivacidad = z.strictObject({ oculto: z.boolean().optional(), publica: z.boolean().optional() });

export interface Privacidad { apodo: string | null; proximoCambio: string | null; oculto: boolean; publica: boolean }

const errorFormato = () => new ErrorHttp(400, "apodo_formato", "De 4 a 20 letras, números o _");
const errorNoPermitido = () => new ErrorHttp(400, "apodo_no_permitido", "Ese apodo no está permitido");
const errorCogido = () => new ErrorHttp(409, "apodo_cogido", "Ese apodo ya está cogido");
const errorPlazo = (proximoCambio: string) =>
  new ErrorHttp(409, "apodo_plazo", "Aún no puedes cambiar de apodo", {}, { proximoCambio });

/** Cuándo se podrá volver a cambiar: 30 días después de la última elección (nulo si no hay constancia de ella). */
const proximoCambioDe = (cambiado: string | null): string | null =>
  cambiado === null ? null : iso(Date.parse(cambiado) + DIAS_CAMBIO_APODO * DIA_MS);

/**
 * ¿Está `normal` cogido para este usuario? Lo está si lo usa otra cuenta o si lo retiene otro que aún no caducó (o
 * una cuenta ya borrada). Su propio apodo y lo que tiene retenido para él cuentan como libres.
 */
async function estaCogido(db: D1Database, normal: string, usuarioId: string, ahora: string): Promise<boolean> {
  const fila = await db.prepare(
    `SELECT EXISTS (SELECT 1 FROM usuarios WHERE apodo_normal = ?1 AND id <> ?2)
         OR EXISTS (SELECT 1 FROM apodos_retenidos WHERE normal = ?1 AND hasta > ?3 AND (dueno IS NULL OR dueno <> ?2)) AS si`,
  ).bind(normal, usuarioId, ahora).first<{ si: number }>();
  return fila?.si === 1;
}

/** GET /api/yo/apodo/libre?apodo=: si el apodo sirve y está libre, y si no, por qué. Limitado a 30 por minuto y usuario. */
export async function apodoLibre(env: Env, usuario: Usuario, apodo: string | null): Promise<Response> {
  exigirRegistrado(usuario);
  await limitar(env.LIMITE_APODO, `apodo:${usuario.id}`);
  const texto = apodo ?? "";
  const motivo: MotivoApodo | null = validarApodo(texto);
  if (motivo) return json({ libre: false, motivo });
  if (await estaCogido(env.DB, normalizarApodo(texto), usuario.id, iso(Date.now()))) return json({ libre: false, motivo: "cogido" });
  return json({ libre: true });
}

/**
 * PUT /api/yo/apodo {apodo}: elegir el primero (que ya pone en marcha el plazo) o cambiarlo (uno cada 30 días). El mismo
 * apodo con otras mayúsculas es un 200 que solo cambia cómo se ve, sin gastar el plazo. El apodo viejo queda retenido
 * para su dueño; el nuevo, si estaba retenido para él, deja de estarlo.
 */
export async function elegirApodo(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const datos = PeticionApodo.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const { apodo } = datos.data;
  const motivo = validarApodo(apodo);
  if (motivo === "formato") throw errorFormato();
  if (motivo === "no_permitido") throw errorNoPermitido();
  const normal = normalizarApodo(apodo);
  const ahora = Date.now();
  const cuando = iso(ahora);
  const antes = await env.DB.prepare("SELECT apodo_normal, apodo_cambiado FROM usuarios WHERE id = ?").bind(usuario.id)
    .first<{ apodo_normal: string | null; apodo_cambiado: string | null }>();
  if (!antes) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const plazo = proximoCambioDe(antes.apodo_cambiado);

  if (antes.apodo_normal === normal) {   // el mismo apodo con otro aspecto: no es un cambio
    await env.DB.prepare("UPDATE usuarios SET apodo = ? WHERE id = ? AND apodo_normal = ?").bind(apodo, usuario.id, normal).run();
    return json({ apodo, proximoCambio: plazo ?? cuando });
  }
  if (antes.apodo_normal !== null && plazo !== null && Date.parse(plazo) > ahora) throw errorPlazo(plazo);
  if (await estaCogido(env.DB, normal, usuario.id, cuando)) throw errorCogido();

  // Todo en un lote (una transacción). La primera sentencia es la guarda: solo cambia si la fila sigue como se leyó (así
  // dos dispositivos del mismo usuario no se pisan) y si nadie retuvo el apodo entretanto; el índice único decide entre
  // dos cuentas. Lo demás depende de que la guarda se aplicara.
  const hasta = iso(ahora + DIAS_RETENCION_APODO * DIA_MS);
  const haCambiado = "EXISTS (SELECT 1 FROM usuarios WHERE id = ?2 AND apodo_normal = ?1 AND apodo_cambiado = ?3)";
  const sentencias = [
    env.DB.prepare(
      `UPDATE usuarios SET apodo = ?1, apodo_normal = ?2, apodo_cambiado = ?3
       WHERE id = ?4 AND apodo_normal IS ?5 AND apodo_cambiado IS ?6
         AND NOT EXISTS (SELECT 1 FROM apodos_retenidos WHERE normal = ?2 AND hasta > ?3 AND (dueno IS NULL OR dueno <> ?4))`,
    ).bind(apodo, normal, cuando, usuario.id, antes.apodo_normal, antes.apodo_cambiado),
    env.DB.prepare(`DELETE FROM apodos_retenidos WHERE normal = ?1 AND ${haCambiado}`).bind(normal, usuario.id, cuando),
  ];
  if (antes.apodo_normal !== null) {   // el primer apodo no deja nada retenido
    sentencias.push(env.DB.prepare(
      `INSERT INTO apodos_retenidos (normal, dueno, hasta)
       SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM usuarios WHERE id = ?2 AND apodo_normal = ?4 AND apodo_cambiado = ?5)
       ON CONFLICT (normal) DO UPDATE SET dueno = excluded.dueno, hasta = excluded.hasta`,
    ).bind(antes.apodo_normal, usuario.id, hasta, normal, cuando));
  }
  let resultados: D1Result[];
  try {
    resultados = await env.DB.batch(sentencias);
  } catch (e) {
    // otra cuenta se quedó el apodo entre la comprobación y la escritura (el lote entero se deshace)
    if (String(e).includes("UNIQUE constraint failed: usuarios.apodo_normal")) throw errorCogido();
    throw e;
  }
  if (resultados[0].meta.changes === 0) {   // la guarda no se aplicó: o cambió la fila, o alguien retuvo el apodo
    const ahoraTiene = await env.DB.prepare("SELECT apodo_cambiado FROM usuarios WHERE id = ?").bind(usuario.id).first<{ apodo_cambiado: string | null }>();
    if (ahoraTiene && ahoraTiene.apodo_cambiado !== antes.apodo_cambiado) throw errorPlazo(proximoCambioDe(ahoraTiene.apodo_cambiado) ?? cuando);
    throw errorCogido();
  }
  return json({ apodo, proximoCambio: iso(ahora + DIAS_CAMBIO_APODO * DIA_MS) });
}

interface FilaPrivacidad { apodo: string | null; apodo_cambiado: string | null; oculto: number; publica: number }
const vistaPrivacidad = (f: FilaPrivacidad): Privacidad =>
  ({ apodo: f.apodo, proximoCambio: f.apodo === null ? null : proximoCambioDe(f.apodo_cambiado), oculto: f.oculto === 1, publica: f.publica === 1 });

/** GET /api/yo/privacidad: el apodo con la fecha del próximo cambio, y si está oculto de los rankings y con la cuenta pública. */
export async function verPrivacidad(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const fila = await env.DB.prepare("SELECT apodo, apodo_cambiado, oculto, publica FROM usuarios WHERE id = ?").bind(usuario.id).first<FilaPrivacidad>();
  if (!fila) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return json(vistaPrivacidad(fila));
}

/** PUT /api/yo/privacidad {oculto?, publica?}: cambia solo lo que viene y devuelve lo mismo que el GET. */
export async function guardarPrivacidad(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const datos = PeticionPrivacidad.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const { oculto, publica } = datos.data;
  const fila = await env.DB.prepare(
    `UPDATE usuarios SET oculto = COALESCE(?1, oculto), publica = COALESCE(?2, publica) WHERE id = ?3
     RETURNING apodo, apodo_cambiado, oculto, publica`,
  ).bind(oculto === undefined ? null : Number(oculto), publica === undefined ? null : Number(publica), usuario.id).first<FilaPrivacidad>();
  if (!fila) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return json(vistaPrivacidad(fila));
}
