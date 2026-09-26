/**
 * Examen (spec del hito 5, §5 y §6): setups nunca vistos, sin resultados hasta cerrar, revisión con el núcleo
 * y posición frente a los exámenes completos del mismo tamaño y nivel.
 */
import { type DecisionRevelada, type RevisionExamen, construirRevision, percentil } from "@app/nucleo";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SESION, json } from "./http";
import { type Filtros, MAX_CANDIDATOS, VENTANA, comprobarLimiteSesiones } from "./sesiones";

export const MAX_TRAMOS_EXAMEN = 6;   // como mucho 6 × VENTANA filas del índice por examen

interface FilaCandidato {
  id: string; azar: number; activo: string; estilo: string; estrategia: string;
  tendencia: string; volatilidad: string; sesion: string; dificultad: string;
}
const COLUMNA: Record<keyof Filtros, keyof FilaCandidato> = {
  activos: "activo", estilos: "estilo", estrategias: "estrategia", dificultades: "dificultad",
  tendencias: "tendencia", volatilidades: "volatilidad", sesiones: "sesion",
};
const cumple = (filtros: Filtros) => (f: FilaCandidato) =>
  (Object.entries(COLUMNA) as [keyof Filtros, keyof FilaCandidato][]).every(([clave, col]) => {
    const elegidos = filtros[clave];
    return !elegidos?.length || (elegidos as string[]).includes(String(f[col]));
  });

/**
 * Hasta `tamano` setups que cumplan los filtros y que el usuario no haya respondido nunca, recorriendo el índice
 * (reserva, azar) desde un punto al azar, tramo a tramo, y dando la vuelta al llegar al final.
 */
export async function elegirNoVistos(db: D1Database, usuarioId: string, filtros: Filtros, tamano: number,
                                     inicio: number): Promise<string[]> {
  const elegidos: string[] = [];
  let desde = inicio;
  let vuelta = false;
  for (let tramo = 0; tramo < MAX_TRAMOS_EXAMEN && elegidos.length < tamano; tramo++) {
    const { results } = await db.prepare(
      `SELECT id, azar, activo, estilo, estrategia, tendencia, volatilidad, sesion, dificultad
       FROM setups INDEXED BY setups_azar WHERE reserva = 0 AND azar >= ?${vuelta ? " AND azar < ?" : ""}
       ORDER BY azar LIMIT ${VENTANA}`,
    ).bind(desde, ...(vuelta ? [inicio] : [])).all<FilaCandidato>();
    const candidatos = results.filter(cumple(filtros)).map((f) => f.id);
    for (let i = 0; i < candidatos.length && elegidos.length < tamano; i += MAX_CANDIDATOS) {
      const trozo = candidatos.slice(i, i + MAX_CANDIDATOS);
      const vistos = await db.prepare(
        `SELECT setup FROM respuestas WHERE usuario = ? AND setup IN (${trozo.map(() => "?").join(", ")})`,
      ).bind(usuarioId, ...trozo).all<{ setup: string }>();
      const yaVistos = new Set(vistos.results.map((v) => v.setup));
      for (const id of trozo) if (!yaVistos.has(id) && elegidos.length < tamano) elegidos.push(id);
    }
    if (results.length < VENTANA) {
      if (vuelta) break;
      vuelta = true;
      desde = 0;
    } else {
      desde = results[results.length - 1].azar + 1;
    }
  }
  return elegidos;
}

export async function crearExamen(env: Env, usuario: Usuario, p: { nivel: 1 | 2; tamano: number; filtros: Filtros }): Promise<Response> {
  const abierto = await env.DB.prepare("SELECT id FROM sesiones WHERE usuario = ? AND tipo = 'examen' AND estado = 'en_curso'")
    .bind(usuario.id).first();
  if (abierto) throw new ErrorHttp(409, "examen_abierto", "Ya tienes un examen a medias: termínalo antes de empezar otro");
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const inicio = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const ids = await elegirNoVistos(env.DB, usuario.id, p.filtros, p.tamano, inicio);
  // Sin setups suficientes no se guarda nada: un examen vacío bloquearía los siguientes.
  if (ids.length < p.tamano) {
    throw new ErrorHttp(422, "sin_setups", "No hay suficientes setups sin ver con esos filtros", {}, { disponibles: ids.length });
  }
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', ?, ?, ?, ?)")
      .bind(id, usuario.id, p.nivel, JSON.stringify(p.filtros), new Date().toISOString(), p.tamano),
    ...ids.map((setup, orden) => env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, ?)").bind(id, setup, orden)),
  ]);
  return json({ id, setups: ids }, 201);
}

interface FilaDecision {
  id: number; setup: string; nivel: 1 | 2; decision: string; r_compra: number; r_venta: number; creada: string;
  direccion: "compra" | "venta"; activo: string; estrategia: string; tendencia: string; volatilidad: string; sesion: string; dificultad: string;
}
export const aDecision = (f: FilaDecision): DecisionRevelada => ({
  id: f.id, setup: f.setup, nivel: f.nivel, decision: f.decision, direccion: f.direccion, rCompra: f.r_compra, rVenta: f.r_venta,
  fecha: f.creada,
  categorias: { activo: f.activo, estrategia: f.estrategia, tendencia: f.tendencia, volatilidad: f.volatilidad, sesion: f.sesion, dificultad: f.dificultad },
});
export const COLUMNAS_DECISION = `r.id, r.setup, r.nivel, r.decision, r.r_compra, r.r_venta, r.creada,
  st.direccion, st.activo, st.estrategia, st.tendencia, st.volatilidad, st.sesion, st.dificultad`;

export async function decisionesDeSesion(db: D1Database, sesionId: string): Promise<DecisionRevelada[]> {
  const { results } = await db.prepare(
    `SELECT ${COLUMNAS_DECISION} FROM respuestas r JOIN setups st ON st.id = r.setup WHERE r.sesion = ? ORDER BY r.id`,
  ).bind(sesionId).all<FilaDecision>();
  return results.map(aDecision);
}

export interface SesionExamen { id: string; usuario: string; nivel: 1 | 2; tamano: number; estado: string; revision: string | null }

/** Cierra el examen con lo respondido, guarda la revisión y su ventaja, y sube la versión del progreso. Idempotente. */
export async function cerrarExamen(db: D1Database, sesion: SesionExamen): Promise<RevisionExamen> {
  if (sesion.estado === "terminada" && sesion.revision) return JSON.parse(sesion.revision);
  const revision = construirRevision(await decisionesDeSesion(db, sesion.id), sesion.nivel, sesion.tamano);
  const cierre = await db.prepare(
    "UPDATE sesiones SET estado = 'terminada', terminada = ?, completa = ?, revision = ?, ventaja = ? WHERE id = ? AND estado = 'en_curso'",
  ).bind(new Date().toISOString(), revision.completa ? 1 : 0, JSON.stringify(revision), revision.veredicto.ventaja, sesion.id).run();
  if (cierre.meta.changes === 1) {
    await db.prepare("UPDATE usuarios SET progreso_version = progreso_version + 1 WHERE id = ?").bind(sesion.usuario).run();
  } else {   // otra petición lo cerró entretanto: vale lo que guardó ella
    const guardada = await db.prepare("SELECT revision FROM sesiones WHERE id = ?").bind(sesion.id).first<{ revision: string }>();
    return JSON.parse(guardada!.revision);
  }
  return revision;
}

async function posicionDe(db: D1Database, sesionId: string, nivel: number, tamano: number): Promise<{ percentil: number | null; comparables: number }> {
  const propia = await db.prepare("SELECT ventaja, completa FROM sesiones WHERE id = ?").bind(sesionId)
    .first<{ ventaja: number | null; completa: number }>();
  const v = propia?.ventaja ?? null;
  const fila = await db.prepare(
    `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE ventaja < ?) AS debajo, COUNT(*) FILTER (WHERE ventaja = ?) AS iguales
     FROM sesiones WHERE tipo = 'examen' AND nivel = ? AND tamano = ? AND completa = 1 AND ventaja IS NOT NULL AND id != ?`,
  ).bind(v ?? 0, v ?? 0, nivel, tamano, sesionId).first<{ total: number; debajo: number; iguales: number }>();
  const comparables = fila?.total ?? 0;
  if (v === null || !propia?.completa) return { percentil: null, comparables };
  return { percentil: percentil(fila!.debajo, fila!.iguales, comparables), comparables };
}

async function examenDe(db: D1Database, usuario: Usuario, id: string): Promise<SesionExamen> {
  if (!ID_SESION.test(id)) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const s = await db.prepare("SELECT id, usuario, nivel, tamano, estado, revision FROM sesiones WHERE id = ? AND usuario = ? AND tipo = 'examen'")
    .bind(id, usuario.id).first<SesionExamen>();
  if (!s) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return s;
}

export async function terminarExamen(env: Env, usuario: Usuario, id: string): Promise<Response> {
  const s = await examenDe(env.DB, usuario, id);
  const revision = await cerrarExamen(env.DB, s);
  return json({ ...revision, id, posicion: await posicionDe(env.DB, id, s.nivel, s.tamano) });
}

export async function verRevision(env: Env, usuario: Usuario, id: string): Promise<Response> {
  const s = await examenDe(env.DB, usuario, id);
  if (s.estado !== "terminada" || !s.revision) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return json({ ...JSON.parse(s.revision), id, posicion: await posicionDe(env.DB, id, s.nivel, s.tamano) });
}

/** El examen a medias del usuario, para seguirlo desde cualquier dispositivo; 204 si no hay. */
export async function examenActual(env: Env, usuario: Usuario): Promise<Response> {
  const s = await env.DB.prepare("SELECT id, nivel, tamano, filtros FROM sesiones WHERE usuario = ? AND tipo = 'examen' AND estado = 'en_curso'")
    .bind(usuario.id).first<{ id: string; nivel: number; tamano: number; filtros: string }>();
  if (!s) return new Response(null, { status: 204 });
  const [setups, respondidos] = await Promise.all([
    env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ? ORDER BY orden").bind(s.id).all<{ setup: string }>(),
    env.DB.prepare("SELECT setup FROM respuestas WHERE sesion = ? ORDER BY id").bind(s.id).all<{ setup: string }>(),
  ]);
  return json({ id: s.id, nivel: s.nivel, tamano: s.tamano, filtros: JSON.parse(s.filtros),
                setups: setups.results.map((f) => f.setup), respondidos: respondidos.results.map((f) => f.setup) });
}
