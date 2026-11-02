/**
 * Perfil público (spec del hito 8, §7.2): el apodo y el rango de cualquiera que no esté oculto y, si su cuenta es pública,
 * su gráfica, su % de aciertos del mes, sus retos de fondeo y su reto diario. Nunca el email, las sesiones de
 * entrenamiento setup a setup, los exámenes ni los ajustes. Que no exista, que esté oculto o que se borrara es lo mismo
 * para quien mira: el mismo 404 con el mismo cuerpo.
 */
import { MIN_DECISIONES_ACIERTOS, fechaUtc, normalizarApodo, periodoDe, validarApodo } from "@app/nucleo";
import type { Env } from "./env";
import { filasHistorialDiario, rachaDe } from "./diario";
import { ErrorHttp, json } from "./http";
import { type VistaRango, graficaDe, vistaRango } from "./puntuacion";
import { TIPOS_RANKING, type TipoRanking, esLeyenda, periodoActual, posicionEn } from "./rankings";
import { type MedallaVista, medallasDe } from "./medallas";
import { type Insignia, insigniasDe } from "./temporadas";

/** Cuántos retos de fondeo salen en un perfil público. */
export const MAX_FONDEOS_PERFIL = 20;

export interface PerfilPublico {
  apodo: string; rango: VistaRango;
  rankings: { tipo: TipoRanking; puesto: number; total: number; cifra: number }[];   // periodo actual, solo donde sale
  medallas: MedallaVista[];   // también con la cuenta privada: salen de clasificaciones públicas (spec del hito 9, §10)
  insignias: Insignia[];
  publico?: {
    grafica: { fecha: string; puntuacion: number }[];
    aciertosMes: { pct: number | null; decisiones: number };   // el % solo con las decisiones del ranking (90)
    fondeos: { modo: "libre" | "torneo"; capital: number; saldo: number; pct: number | null; motivo: string | null; terminada: string | null }[];
    racha: { actual: number; maxima: number };
    diarios: { fecha: string; numero: number; rTotal: number }[];   // los 20 últimos
  };
}

type Publico = NonNullable<PerfilPublico["publico"]>;

const noDisponible = () => new ErrorHttp(404, "perfil_no_disponible", "Este perfil no está disponible");

/** El apodo que viene en la dirección, o null si no puede ser el de nadie (mal codificado o de formato imposible). */
function apodoDeRuta(segmento: string): string | null {
  try {
    const apodo = decodeURIComponent(segmento);
    return validarApodo(apodo) === "formato" ? null : apodo;
  } catch {
    return null;
  }
}

async function datosPublicos(db: D1Database, usuarioId: string, ahora: number): Promise<Publico> {
  const [grafica, mes, fondeos, racha, diarios] = await Promise.all([
    graficaDe(db, usuarioId, new Date(periodoDe("temporada", ahora).inicio).toISOString().slice(0, 10)),   // la de «Tu rango»: la temporada
    db.prepare("SELECT pct, decisiones FROM aciertos_mes WHERE usuario = ? AND mes = ?").bind(usuarioId, periodoDe("mes", ahora).clave)
      .first<{ pct: number | null; decisiones: number }>(),
    db.prepare(
      `SELECT f.modo, f.capital, f.saldo, f.pct, f.motivo, f.terminada FROM sesiones s JOIN retos_fondeo f ON f.sesion = s.id
       WHERE s.usuario = ? AND s.tipo = 'fondeo' ORDER BY s.creada DESC LIMIT ${MAX_FONDEOS_PERFIL}`,
    ).bind(usuarioId).all<Publico["fondeos"][number]>(),
    rachaDe(db, usuarioId, fechaUtc(ahora)),
    filasHistorialDiario(db, usuarioId, null),
  ]);
  return {
    grafica, fondeos: fondeos.results, racha,
    aciertosMes: { pct: mes && mes.decisiones >= MIN_DECISIONES_ACIERTOS ? mes.pct : null, decisiones: mes?.decisiones ?? 0 },
    diarios: diarios.map((d) => ({ fecha: d.fecha, numero: d.numero, rTotal: d.rTotal })),
  };
}

/**
 * GET /api/perfiles/:apodo: cualquiera con sesión, también un invitado. Se busca por la forma normalizada, así que el
 * enlace con otras mayúsculas también vale. Nunca se guarda en caché: pasar a privada oculta todo al momento.
 */
export async function verPerfil(env: Env, segmento: string): Promise<Response> {
  const escrito = apodoDeRuta(segmento);
  const fila = escrito === null ? null : await env.DB.prepare("SELECT id, apodo, oculto, publica FROM usuarios WHERE apodo_normal = ?")
    .bind(normalizarApodo(escrito)).first<{ id: string; apodo: string; oculto: number; publica: number }>();
  if (!fila || fila.oculto === 1) throw noDisponible();   // ocultarse gana a la cuenta pública
  const [rango, publico, medallas, insignias] = await Promise.all([
    vistaRango(env.DB, fila.id),
    fila.publica === 1 ? datosPublicos(env.DB, fila.id, Date.now()) : undefined,
    medallasDe(env.DB, fila.id),
    insigniasDe(env.DB, fila.id),
  ]);
  // la cifra y el puesto de cada ranking del periodo actual en el que sale: lo justo para comprobar que está ahí
  const ahora = Date.now();
  const posiciones = await Promise.all(TIPOS_RANKING.map(async (tipo) => ({ tipo, tu: await posicionEn(env.DB, tipo, periodoActual(tipo, ahora), fila.id, ahora) })));
  const rankings = posiciones.filter(({ tu }) => tu.motivo === null && tu.puesto !== null && tu.cifra !== null)
    .map(({ tipo, tu }) => ({ tipo, puesto: tu.puesto!, total: tu.total, cifra: tu.cifra! }));
  const perfil: PerfilPublico = { apodo: fila.apodo, rango: { ...rango, leyenda: await esLeyenda(env.DB, fila.id, rango.puntuacion) }, rankings, medallas, insignias,
    ...(publico && { publico }) };
  return json(perfil);
}
