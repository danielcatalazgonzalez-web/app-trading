/**
 * Examen (spec del hito 5, §5 y §6, y spec del 2026-10-29, §4.3 con el cambio del 2026-10-31): igual para todos, 30
 * difíciles de nivel 2 que el usuario no haya visto (y, si se acaban, medios sin ver), sin resultados hasta cerrar; al
 * cerrarlo, los que falten cuentan como fallados. Revisión con el núcleo y posición frente a los exámenes completos del
 * mismo tamaño y nivel.
 */
import {
  type DecisionRevelada, type RevisionExamen, SIN_RESPUESTA, type SetupDespues, construirRevision, percentil,
} from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import { RESERVA_COMPETICION } from "./catalogo";
import type { Env } from "./env";
import { ErrorHttp, ID_SESION, json, noEncontradoPorRegla } from "./http";
import {
  type Filtros, VENTANA, bajoTopeSesiones, comprobarLimiteSesiones, distanciaDesde, errorTopeSesiones, porActivo, reservadosEnOtras,
  sentenciasSesionSetups, setupsReservados,
} from "./sesiones";
import { despuesDeDiario, despuesDeReserva } from "./diario";
import { despuesDeReto } from "./fondeo-jugar";
import { listaDeReto } from "./fondeo";
import { puntuarPendientes } from "./puntuacion";
import { datosDeSesion } from "./setups";
import { conSpreadAlto } from "./spread";

export const MAX_TRAMOS_EXAMEN = 6;   // como mucho 6 × VENTANA filas del índice por examen
/** Filas del índice que mira el primer tramo por cada setup que se busca: en el examen, algo menos de un tercio son difíciles. */
const FILAS_POR_SETUP = 8;
/** El examen, igual para todos (spec del 2026-10-29, §4.3): ni el tamaño ni el nivel se eligen. */
export const TAMANO_EXAMEN = 30;
export const NIVEL_EXAMEN = 2;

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
 * desde un punto al azar, tramo a tramo, y dando la vuelta al llegar al final. Con filtro de activos, cada activo
 * elegido avanza por su parte del índice (reserva, activo, azar) y el tramo reparte VENTANA filas entre ellos
 * (spec del hito 10, §8 bis); sin él, un solo recorrido del índice (reserva, azar). Cada fila trae si el usuario ya la
 * vio (por el índice de respuestas por usuario y setup): un tramo es una sola consulta, aunque lo haya visto casi todo.
 *
 * Con `sinSpreadAlto` (el R2 de los setups; los duelos y el examen), tampoco los que tienen el spread por encima de medio
 * stop (informe del 2026-12-07, punto 1b): los candidatos de cada tramo, ya en orden, se leen por tandas de lo que falta;
 * los altos se saltan y la siguiente tanda los repone. Como mucho 2 × `tamano` lecturas: si se acaban, salen los que
 * haya, menos de los pedidos. Entrenar no la pasa.
 */
export async function elegirNoVistos(db: D1Database, usuarioId: string, filtros: Filtros, tamano: number,
                                     inicio: number, reserva = 0, sinSpreadAlto?: R2Bucket): Promise<string[]> {
  const elegidos: string[] = [];
  const activos: (string | null)[] = filtros.activos?.length ? [...new Set(filtros.activos)] : [null];
  const cursores = activos.map((activo) => ({ activo, desde: inicio, vuelta: false, fin: false }));
  // también cuentan como vistos (spec del hito 7, §6), con lo que tiene en Entrenar sin contestar (auditoría del 2026-11-04, §3.2.1)
  const abiertos = await setupsReservados(db, usuarioId);
  const maxLecturas = 2 * tamano;
  let lecturas = 0;
  /** Los candidatos que entran, en su orden: con `sinSpreadAlto`, sin los altos y mientras queden lecturas. */
  const tomar = async (candidatos: string[]) => {
    if (!sinSpreadAlto) {
      elegidos.push(...candidatos.slice(0, tamano - elegidos.length));
      return;
    }
    for (let i = 0; i < candidatos.length && elegidos.length < tamano && lecturas < maxLecturas;) {
      const tanda = candidatos.slice(i, i + Math.min(tamano - elegidos.length, maxLecturas - lecturas));
      i += tanda.length;
      lecturas += tanda.length;
      const altos = await conSpreadAlto(sinSpreadAlto, tanda);
      elegidos.push(...tanda.filter((id) => !altos.has(id)));
    }
  };
  for (let tramo = 0; tramo < MAX_TRAMOS_EXAMEN && elegidos.length < tamano && lecturas < maxLecturas; tramo++) {
    const vivos = cursores.filter((c) => !c.fin);
    if (vivos.length === 0) break;
    // el primer tramo es corto (casi siempre basta) y cada uno dobla al anterior, hasta VENTANA: los tramos siguen uno tras
    // otro, así que salen los mismos setups y solo se leen menos filas
    const cada = porActivo(cursores.length, Math.min(VENTANA, tamano * FILAS_POR_SETUP * 2 ** tramo));
    const respuestas = await db.batch<FilaCandidato & { visto: number }>(vivos.map((c) => db.prepare(
      `SELECT c.id, c.azar, c.activo, c.estilo, c.estrategia, c.tendencia, c.volatilidad, c.sesion, c.dificultad,
         EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = ? AND r.setup = c.id) AS visto
       FROM setups c INDEXED BY ${c.activo ? "setups_activo_azar" : "setups_azar"}
       WHERE c.reserva = ${reserva}${c.activo ? " AND c.activo = ?" : ""} AND c.azar >= ?${c.vuelta ? " AND c.azar < ?" : ""}
       ORDER BY c.azar LIMIT ${cada}`,
    ).bind(usuarioId, ...(c.activo ? [c.activo] : []), c.desde, ...(c.vuelta ? [inicio] : []))));
    // los de todos los activos, por distancia desde el punto de partida: así el examen los mezcla
    const distancia = distanciaDesde(inicio);
    const candidatos = respuestas.flatMap((r) => r.results).filter((f) => !f.visto && !abiertos.has(f.id)).filter(cumple(filtros))
      .sort((a, b) => distancia(a.azar) - distancia(b.azar)).map((f) => f.id);
    await tomar(candidatos);
    vivos.forEach((c, i) => {
      const filas = respuestas[i].results;
      if (filas.length < cada) {   // se acabó su parte del índice: da la vuelta o, si ya la dio, termina
        if (c.vuelta) c.fin = true;
        else {
          c.vuelta = true;
          c.desde = 0;
        }
      } else {
        c.desde = filas[filas.length - 1].azar + 1;
      }
    });
  }
  return elegidos;
}

/**
 * Los setups de un examen (spec del 2026-10-29, §4.3, con el cambio del 2026-10-31): difíciles que el usuario no haya visto
 * nunca y, si no llegan a 30, medios sin ver, todos del grupo de competición (Entrenar no los sirve: `RESERVA_COMPETICION`).
 * Nunca uno ya visto: su resultado se puede consultar en Progreso. Puede devolver menos de 30. Van por fecha, como en el
 * Competitivo: el gráfico de un setup enseña lo anterior a él, así que solo puede enseñar cómo acabaron los ya contestados
 * (y no se nota cuáles son medios). Con `sinSpreadAlto`, ni difíciles ni medios con el spread por encima de medio stop.
 */
export async function elegirExamen(db: D1Database, usuarioId: string, inicio: number, sinSpreadAlto?: R2Bucket): Promise<string[]> {
  const elegir = (dificultad: string, cuantos: number) =>
    elegirNoVistos(db, usuarioId, { dificultades: [dificultad as "dificil" | "media"] }, cuantos, inicio, RESERVA_COMPETICION, sinSpreadAlto);
  const dificiles = await elegir("dificil", TAMANO_EXAMEN);
  const ids = dificiles.length < TAMANO_EXAMEN ? [...dificiles, ...await elegir("media", TAMANO_EXAMEN - dificiles.length)] : dificiles;
  if (ids.length < TAMANO_EXAMEN) return ids;
  // uno sin fecha (no hay ninguno en el catálogo), al final: no se sabe a cuáles enseñaría
  const { results } = await db.prepare(`SELECT id FROM setups WHERE id IN (${ids.map(() => "?").join(", ")}) ORDER BY momento IS NULL, momento, id`)
    .bind(...ids).all<{ id: string }>();
  return results.map((f) => f.id);
}

const examenAbierto = () => new ErrorHttp(409, "examen_abierto", "Ya tienes un examen a medias: termínalo antes de empezar otro");

export async function crearExamen(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario, "hacer exámenes");
  const abierto = await env.DB.prepare("SELECT id FROM sesiones WHERE usuario = ? AND tipo = 'examen' AND estado = 'en_curso'")
    .bind(usuario.id).first();
  if (abierto) throw examenAbierto();
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const inicio = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const ids = await elegirExamen(env.DB, usuario.id, inicio, env.SETUPS);
  // Sin setups suficientes no se crea el examen (uno vacío bloquearía los siguientes), pero el intento se apunta
  // como una sesión de entrenamiento vacía y ya terminada: así cuenta para el tope y buscar no sale gratis.
  if (ids.length < TAMANO_EXAMEN) {
    await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, estado) VALUES (?, ?, 'entrenamiento', ?, '{}', ?, 'terminada')")
      .bind(crypto.randomUUID(), usuario.id, NIVEL_EXAMEN, new Date().toISOString()).run();
    throw new ErrorHttp(422, "sin_setups", "No quedan setups suficientes para un examen", {}, { disponibles: ids.length });
  }
  const id = crypto.randomUUID();
  const ahora = Date.now();
  const tope = bajoTopeSesiones(usuario.id, ahora);
  let guardada: D1Result;
  try {
    [guardada] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'examen', ?, '{}', ?, ? WHERE ${tope.sql}`)
        .bind(id, usuario.id, NIVEL_EXAMEN, new Date(ahora).toISOString(), TAMANO_EXAMEN, ...tope.valores),
      ...sentenciasSesionSetups(env.DB, id, ids, true),
    ]);
  } catch (e) {
    // dos peticiones a la vez pasaron la comprobación de arriba: el índice sesiones_examen_abierto solo deja guardar una
    if (String(e).includes("UNIQUE constraint failed: sesiones.usuario")) throw examenAbierto();
    throw e;
  }
  if (guardada.meta.changes === 0) await errorTopeSesiones(env.DB, usuario.id);
  return json({ id, setups: ids }, 201);
}

export interface FilaDecision {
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

/** Las decisiones contestadas de una sesión, en orden (sin los «sin_respuesta» de un examen cerrado antes de tiempo). */
export async function decisionesDeSesion(db: D1Database, sesionId: string): Promise<DecisionRevelada[]> {
  const { results } = await db.prepare(
    `SELECT ${COLUMNAS_DECISION} FROM respuestas r JOIN setups st ON st.id = r.setup
     WHERE r.sesion = ? AND r.decision <> '${SIN_RESPUESTA}' ORDER BY r.id`,
  ).bind(sesionId).all<FilaDecision>();
  return results.map(aDecision);
}

export interface SesionExamen { id: string; usuario: string; nivel: 1 | 2; tamano: number; estado: string; revision: string | null }

/** Las veces que el cierre vuelve a leer si entra una respuesta mientras cierra; cada una necesita otra respuesta nueva. */
const INTENTOS_CIERRE = 3;

/**
 * Cierra el examen con lo respondido, guarda la revisión y su ventaja, y sube la versión del progreso. Cada setup sin
 * contestar se apunta como «sin_respuesta» (cambio del 2026-10-31): al puntuar cuenta como fallado en el % y como
 * partida perdida, y no vuelve a salir. Idempotente. No puntúa: lo hace `terminarExamen`, que devuelve el cambio (si la
 * app no llega a pedirlo, las respuestas del examen ya cerrado están reveladas y puntúan en la siguiente llamada que puntúe).
 *
 * La revisión se calcula con las respuestas leídas, y el cierre solo vale si no ha entrado ninguna después (otra
 * pestaña, otro dispositivo): si entró, se lee y se calcula otra vez. Sin eso, esa respuesta puntuaba sin salir en el
 * veredicto (diagnóstico del 2026-11-11, fallo 8).
 */
export async function cerrarExamen(db: D1Database, sesion: SesionExamen): Promise<RevisionExamen> {
  if (sesion.estado === "terminada" && sesion.revision) return JSON.parse(sesion.revision);
  for (let intento = 0; intento < INTENTOS_CIERRE; intento++) {
    const decisiones = await decisionesDeSesion(db, sesion.id);
    const ultima = decisiones.reduce((a, d) => Math.max(a, d.id ?? 0), 0);
    const revision = construirRevision(decisiones, sesion.nivel, sesion.tamano);
    const ahora = new Date().toISOString();
    const [cierre] = await db.batch([
      db.prepare(
        `UPDATE sesiones SET estado = 'terminada', terminada = ?, completa = ?, revision = ?, ventaja = ?
         WHERE id = ? AND estado = 'en_curso' AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = sesiones.id AND r.id > ?)`,
      ).bind(ahora, revision.completa ? 1 : 0, JSON.stringify(revision), revision.veredicto.ventaja, sesion.id, ultima),
      // el recuento del percentil (auditoría del 2026-11-04, §3.3.3): un completo más con su ventaja, solo si lo cerró este lote
      db.prepare(
        `INSERT INTO ventajas_examen (nivel, tamano, ventaja, n)
         SELECT nivel, tamano, ROUND(ventaja, 2), 1 FROM sesiones WHERE id = ? AND terminada = ? AND completa = 1 AND ventaja IS NOT NULL
         ON CONFLICT (nivel, tamano, ventaja) DO UPDATE SET n = n + 1`,
      ).bind(sesion.id, ahora),
      // los que faltan, con el examen ya cerrado; si otra petición los apuntó antes, no queda ninguno que añadir
      db.prepare(
        `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
         SELECT s.usuario, ss.sesion, ss.setup, s.nivel, '${SIN_RESPUESTA}', 0, 0, ? FROM sesion_setups ss JOIN sesiones s ON s.id = ss.sesion
         WHERE ss.sesion = ? AND s.estado = 'terminada' AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.sesion = ss.sesion AND r.setup = ss.setup)`,
      ).bind(ahora, sesion.id),
    ]);
    if (cierre.meta.changes === 1) {
      await db.prepare("UPDATE usuarios SET progreso_version = progreso_version + 1 WHERE id = ?").bind(sesion.usuario).run();
      return revision;
    }
    // no lo cerró este lote: o lo cerró otra petición (vale lo que guardó ella) o entró una respuesta y hay que leer otra vez
    const guardada = await db.prepare("SELECT revision FROM sesiones WHERE id = ? AND estado = 'terminada'").bind(sesion.id).first<{ revision: string }>();
    if (guardada) return JSON.parse(guardada.revision);
  }
  throw new ErrorHttp(503, "interno", "No se ha podido cerrar el examen: inténtalo otra vez");
}

/**
 * Los puntos de cada setup contestado del examen que puntuó y, aparte, lo que restaron los que faltaban al cerrarlo
 * incompleto: sin ellos, la revisión enseñaba menos de la mitad de lo perdido (auditoría del 2026-11-04, §6.3). Null si
 * no faltaba ninguno (o aún no puntuó).
 */
async function puntosDe(db: D1Database, sesionId: string):
  Promise<{ puntos: Record<string, number>; puntosSinRespuesta: { setups: number; puntos: number } | null }> {
  const { results } = await db.prepare("SELECT setup, decision, puntos FROM respuestas WHERE sesion = ? AND puntua = 1")
    .bind(sesionId).all<{ setup: string; decision: string; puntos: number }>();
  const faltaban = results.filter((f) => f.decision === SIN_RESPUESTA);
  return {
    puntos: Object.fromEntries(results.filter((f) => f.decision !== SIN_RESPUESTA).map((f) => [f.setup, f.puntos])),
    puntosSinRespuesta: faltaban.length ? { setups: faltaban.length, puntos: faltaban.reduce((a, f) => a + f.puntos, 0) } : null,
  };
}

/**
 * La posición frente a los demás exámenes completos del mismo tamaño y nivel, del recuento por ventaja (redondeada a la
 * centésima de R) que se suma al cerrar cada uno: unos cientos de filas como mucho, y no todos los exámenes de la
 * historia en cada cierre y cada revisión (auditoría del 2026-11-04, §3.3.3). El propio, si es completo, está en el
 * recuento: se descuenta.
 */
async function posicionDe(db: D1Database, sesionId: string, nivel: number, tamano: number): Promise<{ percentil: number | null; comparables: number }> {
  const fila = await db.prepare(
    `WITH propia AS (SELECT ROUND(ventaja, 2) AS v, completa = 1 AND ventaja IS NOT NULL AS cuenta FROM sesiones WHERE id = ?)
     SELECT (SELECT v FROM propia) AS v, COALESCE((SELECT cuenta FROM propia), 0) AS cuenta,
            COALESCE(SUM(n), 0) AS total, COALESCE(SUM(n) FILTER (WHERE ventaja < (SELECT v FROM propia)), 0) AS debajo,
            COALESCE(SUM(n) FILTER (WHERE ventaja = (SELECT v FROM propia)), 0) AS iguales
     FROM ventajas_examen WHERE nivel = ? AND tamano = ?`,
  ).bind(sesionId, nivel, tamano).first<{ v: number | null; cuenta: number; total: number; debajo: number; iguales: number }>();
  const propio = fila?.cuenta ? 1 : 0;
  const comparables = Math.max(0, (fila?.total ?? 0) - propio);
  if (!fila || fila.v === null || !propio) return { percentil: null, comparables };
  return { percentil: percentil(fila.debajo, Math.max(0, fila.iguales - 1), comparables), comparables };
}

async function examenDe(db: D1Database, usuario: Usuario, id: string): Promise<SesionExamen> {
  if (!ID_SESION.test(id)) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const s = await db.prepare("SELECT id, usuario, nivel, tamano, estado, revision FROM sesiones WHERE id = ? AND usuario = ? AND tipo = 'examen'")
    .bind(id, usuario.id).first<SesionExamen>();
  if (!s) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  return s;
}

/**
 * Cierra el examen (si no se cerró solo con la última respuesta) y puntúa en orden sus respuestas, ya reveladas (spec
 * del hito 8, §4.2): `puntos` por setup y `puntuacion`, el cambio, o null si no quedaba nada (un «terminar» repetido).
 */
export async function terminarExamen(env: Env, usuario: Usuario, id: string): Promise<Response> {
  const s = await examenDe(env.DB, usuario, id);
  const revision = await cerrarExamen(env.DB, s);
  const { cambio } = await puntuarPendientes(env.DB, usuario, Date.now());
  return json({ ...revision, id, posicion: await posicionDe(env.DB, id, s.nivel, s.tamano), ...await puntosDe(env.DB, id),
                puntuacion: cambio });
}

/** La revisión de un examen cerrado. Antes puntúa lo pendiente, como «terminar»: si se perdió su respuesta, aquí salen los puntos. */
export async function verRevision(env: Env, usuario: Usuario, id: string): Promise<Response> {
  const s = await examenDe(env.DB, usuario, id);
  if (s.estado !== "terminada" || !s.revision) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  await puntuarPendientes(env.DB, usuario, Date.now());
  return json({ ...JSON.parse(s.revision), id, posicion: await posicionDe(env.DB, id, s.nivel, s.tamano), ...await puntosDe(env.DB, id) });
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

/** Resultado de un setup para el repaso, con sus puntos: solo si lo respondió y, en un examen, con el examen ya cerrado. */
export async function verResultado(env: Env, usuario: Usuario, sesion: string, setup: string): Promise<Response> {
  const datos = await datosDeSesion(env.DB, usuario, sesion, setup);
  const respondido = await env.DB.prepare(`SELECT puntos FROM respuestas WHERE sesion = ? AND setup = ? AND decision <> '${SIN_RESPUESTA}'`)
    .bind(sesion, setup).first<{ puntos: number | null }>();
  // en un examen, el reto diario, el torneo semanal y un duelo, nada del resultado hasta cerrarlos
  const oculto = datos.tipo === "examen" || datos.tipo === "diario" || datos.tipo === "semanal" || datos.tipo === "duelo";
  if (!respondido) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  if (oculto && datos.estado !== "terminada") throw noEncontradoPorRegla();
  // un duelo cerrado tampoco enseña lo que el jugador aún tiene por jugar en un examen, un reto u otro duelo (auditoría
  // del 2026-11-04, §3.2.2): el rival pudo aceptarlo con esos setups ya reservados
  if (datos.tipo === "duelo" && (await reservadosEnOtras(env.DB, usuario.id, [setup], [sesion])).size > 0) throw noEncontradoPorRegla();
  const { puntos } = respondido;
  if (datos.tipo === "diario") return json({ ...await despuesDeDiario(env, setup, datos.direccion), puntos });
  if (datos.tipo === "semanal") return json({ ...await despuesDeReserva(env, setup), direccion: datos.direccion, puntos });
  if (datos.tipo === "fondeo") return json({ ...await despuesDeReto(env, await listaDeReto(env.DB, sesion), setup, datos.direccion), puntos });
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  return json({ ...despues, direccion: datos.direccion, puntos });
}

export const PAGINA_EXAMENES = 20;

/** Historial de exámenes del usuario, del más reciente al más antiguo, de 20 en 20. */
export async function historialExamenes(env: Env, usuario: Usuario, antes: string | null): Promise<Response> {
  exigirRegistrado(usuario);
  const { results } = await env.DB.prepare(
    `SELECT id, creada, nivel, tamano, estado, completa, revision,
            (SELECT COUNT(*) FROM respuestas r WHERE r.sesion = s.id AND r.decision <> '${SIN_RESPUESTA}') AS respondidas
     FROM sesiones s WHERE usuario = ? AND tipo = 'examen' AND (?2 IS NULL OR creada < ?2)
     ORDER BY creada DESC LIMIT ${PAGINA_EXAMENES}`,
  ).bind(usuario.id, antes).all<{ id: string; creada: string; nivel: number; tamano: number; estado: string; completa: number; revision: string | null; respondidas: number }>();
  return json(results.map((f) => {
    const v = f.revision ? (JSON.parse(f.revision) as RevisionExamen).veredicto : null;
    return { id: f.id, creada: f.creada, nivel: f.nivel, tamano: f.tamano, estado: f.estado, completa: f.completa === 1,
             respondidas: f.respondidas, veredicto: v ? { estado: v.estado, ventaja: v.ventaja, p: v.p } : null };
  }));
}
