/**
 * El final de un reto de fondeo y el historial (spec del hito 7, §7): el mes se revela, la curva del saldo y la revisión
 * del núcleo con el riesgo y el cambio en $ de cada setup, que salen de repetir las decisiones (decisión 5 del plan).
 */
import { type ModoReto, type MotivoFinal, type RevisionFondeo, construirRevision, repetirReto } from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { decisionesDeSesion } from "./examenes";
import { type EstiloReto, filaDeReto, listaDeReto, retoAbierto } from "./fondeo";
import { pasosDeReto } from "./fondeo-jugar";
import { ErrorHttp, ID_SESION, json } from "./http";
import { type EstadoTorneo, type InfoTorneo, filaTorneo, infoConPuesto } from "./torneo";

export const PAGINA_RETOS = 20;

export interface FinalReto {
  id: string; capital: number; estilo: EstiloReto; activos: string[]; desde: string; hasta: string;           // "YYYY-MM-DD", incluidos
  motivo: MotivoFinal; pct: number; saldo: number; curva: number[]; revision: RevisionFondeo;                     // curva: saldo tras cada decisión
  modo: ModoReto; temporada?: string; estadoTorneo?: EstadoTorneo; torneo?: InfoTorneo;                        // los tres últimos, en el torneo
}

export interface FilaHistorialReto {
  id: string; creada: string; capital: number; estilo: EstiloReto; activos: string[];
  estado: "en_curso" | "terminada"; motivo: MotivoFinal | null; pct: number | null;
  modo: ModoReto; temporada?: string; estadoTorneo?: EstadoTorneo;
}

/** El final de un reto propio y cerrado; 404 mientras sigue abierto. */
export async function verFinalReto(env: Env, usuario: Usuario, id: string): Promise<Response> {
  exigirRegistrado(usuario);
  const f = ID_SESION.test(id) ? await filaDeReto(env.DB, id) : null;
  if (!f || f.usuario !== usuario.id || !f.motivo) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const t = f.modo === "torneo" ? await filaTorneo(env.DB, id) : null;
  const [lista, pasos, decisiones] = await Promise.all([listaDeReto(env.DB, id), pasosDeReto(env.DB, id, t?.zona ?? null), decisionesDeSesion(env.DB, id)]);
  const { cambios, curva } = repetirReto(f.capital / 100, pasos.map((p) => p.paso), f.modo !== "torneo");
  const porSetup = new Map(pasos.map((p, i) => [p.setup, { riesgo: p.paso.riesgo, cambio: cambios[i] ?? 0 }]));
  const base = construirRevision(decisiones, 1, lista.length);
  const revision: RevisionFondeo = {
    ...base, setups: base.setups.map((s) => ({ ...s, ...(porSetup.get(s.setup) ?? { riesgo: null, cambio: 0 }) })),
  };
  const final: FinalReto = {
    id, capital: f.capital, estilo: f.estilo, activos: JSON.parse(f.activos) as string[],
    // la ventana [desde, hasta) no incluye su fin, que no tiene por qué ser medianoche: el último día es el de un instante antes
    desde: f.desde.slice(0, 10), hasta: new Date(Date.parse(f.hasta) - 1).toISOString().slice(0, 10),
    motivo: f.motivo, pct: f.pct ?? 0, saldo: f.saldo, curva, revision, modo: f.modo,
    ...(t ? { temporada: t.temporada, estadoTorneo: t.estado, torneo: await infoConPuesto(env.DB, t, usuario.id) } : {}),
  };
  return json(final);
}

/** Retos del usuario, de los dos modos, del más reciente al más antiguo, de 20 en 20 (antes cierra los abiertos que tocan). */
export async function historialRetos(env: Env, usuario: Usuario, antes: string | null): Promise<Response> {
  exigirRegistrado(usuario);
  await retoAbierto(env.DB, usuario.id, "libre");
  await retoAbierto(env.DB, usuario.id, "torneo");
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.creada, s.estado, f.capital, f.estilo, f.activos, f.motivo, f.pct, f.modo, t.temporada, t.estado AS estado_torneo
     FROM sesiones s JOIN retos_fondeo f ON f.sesion = s.id LEFT JOIN torneos_fondeo t ON t.sesion = s.id
     WHERE s.usuario = ? AND s.tipo = 'fondeo' AND (?2 IS NULL OR s.creada < ?2)
     ORDER BY s.creada DESC LIMIT ${PAGINA_RETOS}`,
  ).bind(usuario.id, antes).all<Omit<FilaHistorialReto, "activos" | "temporada" | "estadoTorneo"> & { activos: string; temporada: string | null;
    estado_torneo: EstadoTorneo | null }>();
  return json(results.map(({ temporada, estado_torneo, ...f }): FilaHistorialReto => ({
    ...f, activos: JSON.parse(f.activos) as string[], ...(temporada ? { temporada, estadoTorneo: estado_torneo ?? "en_curso" } : {}),
  })));
}
