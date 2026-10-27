/**
 * El torneo de fondeo (spec del hito 8, §8): una cuenta por participante y temporada de 2 meses (UTC), sin objetivo y
 * sin cierre por inactividad. Romper un límite o salirse la pierde; al acabar la temporada se cierra con su %.
 */
import { DIAS_MINIMOS_TORNEO, type MotivoFinal, fechaLocal, pctFinal, periodoDe, periodoDeClave } from "@app/nucleo";
import { type FilaReto, cerrarReto, filaDeReto } from "./fondeo";
import { posicionEn } from "./rankings";

export type EstadoTorneo = "en_curso" | "terminada" | "perdida";
export interface FilaTorneo { temporada: string; zona: string; dias: number; estado: EstadoTorneo }
/** Lo que ve la app del torneo; `puesto` y `total` salen del ranking (tarea 9). */
export interface InfoTorneo { temporada: string; cierra: string; dias: number; diasMinimos: number; puesto: number | null; total: number }

const POR_LOTE = 20;   // 5 parámetros por cuenta en el cierre: 100 (D1 admite 100 por consulta)

export const temporadaActual = (ahora: number) => periodoDe("temporada", ahora).clave;
export const finTemporada = (temporada: string) => periodoDeClave("temporada", temporada).fin;
const iso = (ms: number) => new Date(ms).toISOString();

/** El estado del torneo tras un final del reto: los límites y salirse la pierden; acabar los setups o la temporada, no. */
export function estadoTrasFinal(final: MotivoFinal | null): EstadoTorneo {
  if (final === null) return "en_curso";
  return final === "fin_mes" || final === "fin_temporada" || final === "superado" ? "terminada" : "perdida";
}

export async function filaTorneo(db: D1Database, sesion: string): Promise<FilaTorneo | null> {
  return db.prepare("SELECT temporada, zona, dias, estado FROM torneos_fondeo WHERE sesion = ?").bind(sesion).first<FilaTorneo>();
}

export function infoTorneo(t: FilaTorneo): InfoTorneo {
  return { temporada: t.temporada, cierra: iso(finTemporada(t.temporada)), dias: t.dias, diasMinimos: DIAS_MINIMOS_TORNEO, puesto: null, total: 0 };
}

/** Lo mismo con tu puesto en el ranking del torneo de esa temporada (el que tendrías, si aún no sales en él). */
export async function infoConPuesto(db: D1Database, t: FilaTorneo, usuarioId: string): Promise<InfoTorneo> {
  const tu = await posicionEn(db, "torneo", t.temporada, usuarioId);
  return { ...infoTorneo(t), puesto: tu.puesto, total: tu.total };
}

/**
 * Respaldo del cierre de la temporada (decisión 11 del plan): si la temporada de esta cuenta ya acabó y sigue abierta, la
 * cierra con el saldo guardado y la hora del final de la temporada. True si la cuenta queda cerrada por eso.
 */
export async function cerrarSiAcabo(db: D1Database, f: FilaReto, ahora: number, t?: FilaTorneo | null): Promise<boolean> {
  if (f.modo !== "torneo" || f.motivo) return false;
  const torneo = t ?? await filaTorneo(db, f.sesion);
  if (!torneo || ahora < finTemporada(torneo.temporada)) return false;
  const cierre = iso(finTemporada(torneo.temporada));
  // si se cuela una decisión entre leer y cerrar, se vuelve a leer y se cierra con su saldo (como al abandonar)
  let fila: FilaReto | null = f;
  for (let intento = 0; fila && !fila.motivo && intento < 3; intento++) {
    if (await cerrarReto(db, fila, "fin_temporada", fila.saldo, cierre)) break;   // también termina la cuenta del torneo
    fila = await filaDeReto(db, f.sesion);
  }
  return true;
}

/**
 * Tras una decisión del torneo: el saldo (y cuándo cambió, para los empates), el estado y, si entró, su fecha local en
 * los días operados. La última sentencia devuelve los días operados de la temporada. Con `tras`, van en el mismo lote
 * que el avance del reto y solo cuentan si el reto quedó en ese punto: o se guarda todo, o nada.
 */
export function sentenciasJugadaTorneo(db: D1Database, sesion: string, t: FilaTorneo, entra: boolean, saldo: number, final: MotivoFinal | null,
                                       ahora: number, tras?: { respondidos: number; ultima: string }): D1PreparedStatement[] {
  const avanzo = (n: number) => tras ? ` AND EXISTS (SELECT 1 FROM retos_fondeo WHERE sesion = ?1 AND respondidos = ?${n} AND ultima = ?${n + 1})` : "";
  const extra = tras ? [tras.respondidos, tras.ultima] : [];
  const sentencias: D1PreparedStatement[] = [];
  if (entra) {
    sentencias.push(db.prepare(`INSERT OR IGNORE INTO dias_torneo (temporada, usuario, fecha)
                                SELECT temporada, usuario, ?2 FROM torneos_fondeo WHERE sesion = ?1 AND usuario IS NOT NULL${avanzo(3)}`)
      .bind(sesion, fechaLocal(t.zona, ahora), ...extra));
  }
  sentencias.push(db.prepare(
    `UPDATE torneos_fondeo SET saldo = ?2, estado = ?3, alcanzado = CASE WHEN saldo <> ?2 THEN ?4 ELSE alcanzado END,
       dias = (SELECT COUNT(*) FROM dias_torneo d WHERE d.temporada = torneos_fondeo.temporada AND d.usuario = torneos_fondeo.usuario)
     WHERE sesion = ?1${avanzo(5)} RETURNING dias`,
  ).bind(sesion, saldo, estadoTrasFinal(final), iso(ahora), ...extra));
  return sentencias;
}

/** Lo mismo, guardado por su cuenta. Devuelve los días operados de la temporada. */
export async function anotarJugadaTorneo(db: D1Database, sesion: string, t: FilaTorneo, entra: boolean, saldo: number,
                                         final: MotivoFinal | null, ahora: number): Promise<number> {
  const resultados = await db.batch<{ dias: number }>(sentenciasJugadaTorneo(db, sesion, t, entra, saldo, final, ahora));
  return resultados.at(-1)?.results[0]?.dias ?? t.dias;
}

interface FilaCierre { sesion: string; usuario: string; capital: number; saldo: number; temporada: string }

/**
 * El cierre de la temporada en la tarea programada: las cuentas del torneo de temporadas ya acabadas que siguen
 * abiertas, de 50 en 50, con su % de ese momento (motivo `fin_temporada`). Fuera de eso, una consulta que no encuentra nada.
 */
export async function cerrarTemporada(db: D1Database, ahora: number): Promise<number> {
  const { results } = await db.prepare(
    `SELECT f.sesion, f.usuario, f.capital, f.saldo, t.temporada FROM torneos_fondeo t JOIN retos_fondeo f ON f.sesion = t.sesion
     WHERE t.estado = 'en_curso' AND t.temporada < ? AND f.motivo IS NULL LIMIT 50`,
  ).bind(temporadaActual(ahora)).all<FilaCierre>();
  const sentencias: D1PreparedStatement[] = [];
  for (let i = 0; i < results.length; i += POR_LOTE) {
    const lote = results.slice(i, i + POR_LOTE);
    const en = lote.map(() => "?").join(", ");
    const sesiones = lote.map((c) => c.sesion);
    const cierre = (c: FilaCierre) => iso(finTemporada(c.temporada));
    sentencias.push(
      db.prepare(`UPDATE retos_fondeo SET motivo = 'fin_temporada',
                    pct = CASE sesion ${lote.map(() => "WHEN ? THEN ?").join(" ")} END,
                    terminada = CASE sesion ${lote.map(() => "WHEN ? THEN ?").join(" ")} END
                  WHERE motivo IS NULL AND sesion IN (${en})`)
        .bind(...lote.flatMap((c) => [c.sesion, pctFinal(c.saldo, c.capital)]), ...lote.flatMap((c) => [c.sesion, cierre(c)]), ...sesiones),
      db.prepare(`UPDATE torneos_fondeo SET estado = 'terminada' WHERE estado = 'en_curso' AND sesion IN (${en})`).bind(...sesiones),
      // como cierreDeSesion: la versión del progreso sube solo con la sesión aún abierta
      db.prepare(`UPDATE usuarios SET progreso_version = progreso_version + 1
                  WHERE id IN (SELECT usuario FROM sesiones WHERE estado = 'en_curso' AND id IN (${en}))`).bind(...sesiones),
      db.prepare(`UPDATE sesiones SET estado = 'terminada', terminada = CASE id ${lote.map(() => "WHEN ? THEN ?").join(" ")} END
                  WHERE estado = 'en_curso' AND id IN (${en})`)
        .bind(...lote.flatMap((c) => [c.sesion, cierre(c)]), ...sesiones),
    );
  }
  if (sentencias.length) await db.batch(sentencias);
  return results.length;
}
