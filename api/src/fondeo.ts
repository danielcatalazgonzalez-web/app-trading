/**
 * Reto de fondeo (spec del hito 7, §5 y §7): crearlo eligiendo el mes, su estado, el cierre por 30 días sin jugar y el
 * cierre en general. El servidor fija la lista al crearlo; la app nunca la recibe ni ve una fecha hasta el final.
 */
import {
  CANDIDATOS_RETO, CAPITALES, CAPITAL_TORNEO, type CandidatoReto, DIAS_INACTIVIDAD, DIAS_VENTANA, LISTA_TORNEO, MIN_SETUPS_RETO,
  type ModoReto, type MotivoFinal, SETUPS_MINIMOS_TORNEO, construirListaReto, elegirListaTorneo, elegirVentana, fechaLocal,
  iniciosVentanas, pctFinal, posicionDia, zonaValida,
} from "@app/nucleo";
import { z } from "zod";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import { RESERVA_COMPETICION } from "./catalogo";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";
import { bajoTopeSesiones, comprobarLimiteSesiones, errorTopeSesiones, sentenciasSesionSetups, setupsReservados } from "./sesiones";
import { type FilaTorneo, type InfoTorneo, cerrarSiAcabo, estadoTrasFinal, filaTorneo, infoConPuesto, temporadaActual, torneoNuevo } from "./torneo";
import type { LectorRankings } from "./rankings";

const DIA_MS = 86_400_000;
const VENTANA_TORNEO = 4000;   // filas del índice (reserva, azar) por tramo: con ~30 % de difíciles, sobran para la lista

/** El estilo del reto; el competitivo mezcla los dos. */
export type EstiloReto = "intradia" | "swing" | "mixto";

export interface EstadoReto {
  id: string; capital: number; estilo: EstiloReto; activos: string[]; saldo: number; saldoInicioDia: number;
  dia: number; dias: number; hoy: number; hoyTotal: number; respondidos: number; total: number; setupActual: string | null;
  modo: ModoReto; torneo?: InfoTorneo;
}

/** Lo del torneo que necesita el estado: la información para la app y la fecha de hoy del jugador (en su zona). */
export interface VistaTorneo { info: InfoTorneo; hoy: string }

export interface FilaReto {
  sesion: string; usuario: string; capital: number; estilo: EstiloReto; activos: string; saldo: number; saldo_dia: number;
  dia: string | null; respondidos: number; desde: string; hasta: string; ultima: string; motivo: MotivoFinal | null; pct: number | null;
  terminada: string | null; modo: ModoReto;
}

export interface SetupLista { setup: string; orden: number; activo: string; momento: string }

const ACTIVOS = z.array(z.string().regex(/^[a-z0-9]{3,12}$/)).max(10);
const PeticionReto = z.strictObject({
  modo: z.literal("libre").optional(),
  capital: z.number().refine((c) => (CAPITALES as readonly number[]).includes(c)),
  estilo: z.enum(["intradia", "swing"]),
  activos: ACTIVOS,
});
/**
 * El competitivo (spec del hito 8, §17): no se elige nada, ni capital ni activos ni estilo, que son los mismos para todos;
 * solo va la zona, para contar los días.
 */
const PeticionTorneo = z.strictObject({ modo: z.literal("torneo"), zona: z.string().max(64) });

const COLUMNAS_RETO = `f.sesion, f.usuario, f.capital, f.estilo, f.activos, f.saldo, f.saldo_dia, f.dia, f.respondidos, f.desde,
  f.hasta, f.ultima, f.motivo, f.pct, f.terminada, f.modo`;

const azar = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const semilla = () => crypto.getRandomValues(new Uint32Array(1))[0];
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const finVentana = (inicio: string, dias = DIAS_VENTANA) => iso(Date.parse(inicio) + dias * DIA_MS);

export async function filaDeReto(db: D1Database, sesion: string): Promise<FilaReto | null> {
  return db.prepare(`SELECT ${COLUMNAS_RETO} FROM retos_fondeo f WHERE f.sesion = ?`).bind(sesion).first<FilaReto>();
}

/** La lista del reto en su orden, con el activo y el momento de cada setup (privados: solo para el servidor). */
export async function listaDeReto(db: D1Database, sesion: string): Promise<SetupLista[]> {
  const { results } = await db.prepare(
    `SELECT ss.setup, ss.orden, st.activo, st.momento FROM sesion_setups ss JOIN setups st ON st.id = ss.setup
     WHERE ss.sesion = ? ORDER BY ss.orden`,
  ).bind(sesion).all<SetupLista>();
  return results;
}

/** Fecha de cierre por inactividad (última jugada + 30 días) si ya pasó; si no, null. */
export function caducado(f: FilaReto, ahora: number): string | null {
  const limite = Date.parse(f.ultima) + DIAS_INACTIVIDAD * DIA_MS;
  return limite < ahora ? new Date(limite).toISOString() : null;
}

/**
 * Cierra el reto (si nadie lo cerró antes) y su sesión, y sube la versión del progreso: sus decisiones pasan a contar
 * en Progreso. Todo en una transacción; repetirlo no cambia nada.
 */
/**
 * Cierra el reto con lo leído en `f`. Si mientras tanto entró una decisión (otro `respondidos`) o ya se cerró, no
 * toca nada y devuelve false: así no se escribe un saldo viejo.
 */
export async function cerrarReto(db: D1Database, f: FilaReto, motivo: MotivoFinal, saldo: number, terminada: string): Promise<boolean> {
  const [cierre] = await db.batch([
    db.prepare("UPDATE retos_fondeo SET motivo = ?, pct = ?, saldo = ?, terminada = ? WHERE sesion = ? AND motivo IS NULL AND respondidos = ?")
      .bind(motivo, pctFinal(saldo, f.capital), saldo, terminada, f.sesion, f.respondidos),
    ...cierreDeSesion(db, f.sesion, f.usuario, terminada),
    // en el torneo, la cuenta del ranking se cierra en el mismo paso (salirse la pierde; el fin de temporada la termina)
    ...(f.modo === "torneo" ? [db.prepare(`UPDATE torneos_fondeo SET estado = ?1 WHERE sesion = ?2 AND estado = 'en_curso'
                                           AND EXISTS (SELECT 1 FROM retos_fondeo WHERE sesion = ?2 AND motivo = ?3)`)
      .bind(estadoTrasFinal(motivo), f.sesion, motivo)] : []),
  ]);
  return (cierre?.meta.changes ?? 0) > 0;
}

/** Cierra la sesión del reto y sube la versión del progreso, solo si seguía abierta y el reto ya tiene motivo. */
export function cierreDeSesion(db: D1Database, sesion: string, usuario: string, terminada: string): D1PreparedStatement[] {
  const retoCerrado = "EXISTS (SELECT 1 FROM retos_fondeo WHERE sesion = ?2 AND motivo IS NOT NULL)";
  return [
    db.prepare(`UPDATE usuarios SET progreso_version = progreso_version + 1
                WHERE id = ?1 AND EXISTS (SELECT 1 FROM sesiones WHERE id = ?2 AND estado = 'en_curso') AND ${retoCerrado}`)
      .bind(usuario, sesion),
    db.prepare(`UPDATE sesiones SET estado = 'terminada', terminada = ?1 WHERE id = ?2 AND estado = 'en_curso' AND ${retoCerrado}`)
      .bind(terminada, sesion),
  ];
}

/**
 * El reto abierto del usuario en ese modo. En el libre, si lleva 30 días sin jugarse, lo cierra como abandonado; en el
 * torneo no hay inactividad, pero si su temporada acabó lo cierra con su % (decisión 11 del plan). Null si no queda.
 */
export async function retoAbierto(db: D1Database, usuarioId: string, modo: ModoReto = "libre"): Promise<FilaReto | null> {
  const f = await db.prepare(
    `SELECT ${COLUMNAS_RETO} FROM sesiones s JOIN retos_fondeo f ON f.sesion = s.id
     WHERE s.usuario = ? AND s.tipo = 'fondeo' AND s.estado = 'en_curso' AND f.modo = ?`,
  ).bind(usuarioId, modo).first<FilaReto>();
  if (!f) return null;
  if (f.motivo !== null) {   // un cierre que se cortó a medias: se termina
    await db.batch(cierreDeSesion(db, f.sesion, f.usuario, f.terminada ?? new Date().toISOString()));
    return null;
  }
  if (f.modo === "torneo") return await cerrarSiAcabo(db, f, Date.now()) ? null : f;
  const cierre = caducado(f, Date.now());
  if (cierre) {
    await cerrarReto(db, f, "abandonado", f.saldo, cierre);
    return null;
  }
  return f;
}

/**
 * Lo que ve la app: saldo, «Día 7 de 22 · 3 de 5 hoy» y el setup que toca. Ninguna fecha. En el torneo no hay días del
 * mes: el día es el del jugador, el de hoy en su zona.
 */
export function estadoReto(f: FilaReto, lista: SetupLista[], torneo?: VistaTorneo): EstadoReto {
  const posicion = torneo ? { dia: 0, dias: 0, hoy: 0, hoyTotal: 0 } : posicionDia(lista.map((s) => s.momento), f.respondidos);
  // si el que toca es de un día nuevo, el día empieza con el saldo actual (como en aplicarDecision)
  const diaActual = torneo ? torneo.hoy : lista[f.respondidos]?.momento.slice(0, 10);
  const saldoInicioDia = !f.motivo && f.dia !== null && diaActual !== undefined && diaActual > f.dia ? f.saldo : f.saldo_dia;
  return {
    id: f.sesion, capital: f.capital, estilo: f.estilo, activos: JSON.parse(f.activos) as string[], saldo: f.saldo, saldoInicioDia,
    ...posicion, respondidos: f.respondidos, total: lista.length, setupActual: f.motivo ? null : lista[f.respondidos]?.setup ?? null,
    modo: f.modo, ...(torneo ? { torneo: torneo.info } : {}),
  };
}

/** La vista del torneo de una cuenta: su información, con su fila en el ranking, y la fecha de hoy en su zona. */
export async function vistaTorneo(env: LectorRankings, t: FilaTorneo, usuarioId: string, ahora = Date.now()): Promise<VistaTorneo> {
  return { info: await infoConPuesto(env, t, usuarioId), hoy: fechaLocal(t.zona, ahora) };
}

interface FilaCandidata { id: string; activo: string; momento: string; cierre: number; visto: number }

/**
 * El mes del reto (§5): 12 ventanas de 30 días al azar; en cada una, la lista sin vistos, sin los del examen y el otro reto
 * abiertos (el libre y el torneo pueden estar a la vez: ninguno enseña cómo acaba un setup que el otro tiene por delante),
 * sin solapes y con 5 por día como mucho. Gana la de menos vistos con 20 setups o más. Null si no hay ninguna.
 */
async function elegirMes(db: D1Database, usuarioId: string, activos: string[], estilo: string,
                         dias = DIAS_VENTANA): Promise<{ lista: CandidatoReto[]; desde: string; hasta: string } | null> {
  const enActivos = activos.map(() => "?").join(", ");
  const rango = await db.prepare(
    `SELECT MIN(momento) AS primera, MAX(momento) AS ultima FROM setups INDEXED BY setups_fondeo
     WHERE reserva = 0 AND activo IN (${enActivos}) AND estilo = ? AND momento IS NOT NULL AND cierre IS NOT NULL`,
  ).bind(...activos, estilo).first<{ primera: string | null; ultima: string | null }>();
  if (!rango?.primera || !rango.ultima) return null;
  const abiertos = await setupsReservados(db, usuarioId);   // con lo de Entrenar sin contestar (auditoría del 2026-11-04, §3.2.1)
  const inicios = iniciosVentanas(rango.primera, rango.ultima, CANDIDATOS_RETO, azar, dias);
  const respuestas = await db.batch<FilaCandidata>(inicios.map((inicio) => db.prepare(
    `SELECT s.id, s.activo, s.momento, s.cierre,
            EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = ? AND r.setup = s.id) AS visto
     FROM setups s INDEXED BY setups_fondeo
     WHERE s.reserva = 0 AND s.activo IN (${enActivos}) AND s.estilo = ? AND s.momento >= ? AND s.momento < ? AND s.cierre IS NOT NULL
     ORDER BY s.momento`,
  ).bind(usuarioId, ...activos, estilo, inicio, finVentana(inicio, dias))));
  const ventanas = respuestas.map(({ results }) => {
    const excluidos = new Set(results.filter((f) => f.visto || abiertos.has(f.id)).map((f) => f.id));
    const candidatos = results.map(({ id, activo, momento, cierre }) => ({ id, activo, momento, cierre }));
    return { lista: construirListaReto(candidatos, excluidos, semilla()), vistos: results.filter((f) => f.visto).length };
  });
  const elegida = elegirVentana(ventanas, azar, MIN_SETUPS_RETO);
  if (elegida === null) return null;
  return { lista: ventanas[elegida].lista, desde: inicios[elegida], hasta: finVentana(inicios[elegida], dias) };
}

/**
 * La lista del competitivo (spec del hito 8, §17): difíciles al azar de todos los activos y estilos, sin los vistos ni los
 * de un examen o reto abiertos, del grupo de competición (Entrenar no los sirve: `RESERVA_COMPETICION`). Recorre un tramo del índice (reserva, azar) desde un punto al azar y, si no basta, da la
 * vuelta desde el principio (como Entrenar). Null si no llegan a los 50 que hacen falta para clasificar.
 */
async function listaDelTorneo(db: D1Database, usuarioId: string): Promise<{ lista: CandidatoReto[]; desde: string; hasta: string } | null> {
  const inicio = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const quiero = Math.ceil(LISTA_TORNEO * 1.5);   // de sobra para los que se caen por solaparse o llenar su día
  // la subconsulta con LIMIT no se funde con la de fuera: primero se corta el tramo y después se filtra
  const tramo = (operador: ">=" | "<", cuantos: number) => db.prepare(
    `SELECT c.id, c.activo, c.momento, c.cierre FROM (
       SELECT id, activo, momento, cierre, dificultad, azar FROM setups INDEXED BY setups_azar
       WHERE reserva = ${RESERVA_COMPETICION} AND azar ${operador} ? ORDER BY azar LIMIT ${VENTANA_TORNEO}
     ) c WHERE c.dificultad = 'dificil' AND c.momento IS NOT NULL AND c.cierre IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = ? AND r.setup = c.id)
     ORDER BY c.azar LIMIT ?`,
  ).bind(inicio, usuarioId, cuantos).all<CandidatoReto>();
  let filas = (await tramo(">=", quiero)).results;
  if (filas.length < quiero) filas = filas.concat((await tramo("<", quiero - filas.length)).results);
  const abiertos = await setupsReservados(db, usuarioId);   // con lo de Entrenar sin contestar (auditoría del 2026-11-04, §3.2.1)
  const lista = elegirListaTorneo(filas.filter((s) => !abiertos.has(s.id)), LISTA_TORNEO);
  if (lista.length < SETUPS_MINIMOS_TORNEO) return null;
  return { lista, desde: lista[0].momento, hasta: iso(Date.parse(lista.at(-1)!.momento) + 1000) };
}

export async function crearReto(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const cuerpo = await leerJson(request);
  const torneo = typeof cuerpo === "object" && cuerpo !== null && (cuerpo as { modo?: unknown }).modo === "torneo";
  const datos = torneo ? PeticionTorneo.safeParse(cuerpo) : PeticionReto.safeParse(cuerpo);
  const activos = datos.success && "activos" in datos.data ? [...new Set(datos.data.activos)] : [];
  if (!datos.success || (!torneo && (activos.length < 1 || activos.length > 3))) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const estilo: EstiloReto = "estilo" in datos.data ? datos.data.estilo : "mixto";
  const modo: ModoReto = torneo ? "torneo" : "libre";
  const capital = "capital" in datos.data ? datos.data.capital : CAPITAL_TORNEO;
  const zona = "zona" in datos.data ? datos.data.zona : null;
  if (zona !== null && !zonaValida(zona)) throw new ErrorHttp(400, "zona", "Zona horaria no válida");
  const temporada = temporadaActual(Date.now());
  if (torneo && await env.DB.prepare("SELECT 1 AS si FROM torneos_fondeo WHERE temporada = ? AND usuario = ?").bind(temporada, usuario.id).first()) {
    throw yaInscrito();
  }
  if (await retoAbierto(env.DB, usuario.id, modo)) throw new ErrorHttp(409, "reto_abierto", "Ya tienes un reto de fondeo a medias");
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const ahora = new Date().toISOString();
  const filtros = JSON.stringify(torneo ? { dificultades: ["dificil"] } : { activos, estilos: [estilo] });
  const mes = torneo ? await listaDelTorneo(env.DB, usuario.id) : await elegirMes(env.DB, usuario.id, activos, estilo);
  if (!mes) {
    // como en el examen: el intento se apunta como una sesión vacía y terminada, así cuenta para el tope
    await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, estado) VALUES (?, ?, 'entrenamiento', 1, ?, ?, 'terminada')")
      .bind(crypto.randomUUID(), usuario.id, filtros, ahora).run();
    if (torneo) throw new ErrorHttp(422, "sin_setups", "Ahora mismo no quedan setups difíciles sin ver para el competitivo");
    throw new ErrorHttp(422, "sin_meses", "No quedan meses con setups sin ver para esos activos; prueba con otros");
  }
  const id = crypto.randomUUID();
  const centimos = capital * 100;
  // la sesión, con el tope dentro del INSERT (auditoría del 2026-11-04, §3.2.5); lo demás del lote, solo si se guardó
  const tope = bajoTopeSesiones(usuario.id, Date.parse(ahora));
  const conSesion = "EXISTS (SELECT 1 FROM sesiones WHERE id = ?)";
  const inserciones = sentenciasSesionSetups(env.DB, id, mes.lista.map((s) => s.id), true);
  let guardada: D1Result;
  try {
    [guardada] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) SELECT ?, ?, 'fondeo', 1, ?, ?, ? WHERE ${tope.sql}`)
        .bind(id, usuario.id, filtros, ahora, mes.lista.length, ...tope.valores),
      ...inserciones,
      env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima, modo)
                      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${conSesion}`)
        .bind(id, usuario.id, centimos, estilo, JSON.stringify(activos), centimos, centimos, mes.desde, mes.hasta, ahora, modo, id),
      ...(torneo ? [env.DB.prepare(`INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, maximo, alcanzado)
                                    SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${conSesion}`)
        .bind(temporada, usuario.id, id, zona, centimos, centimos, ahora, id)] : []),
    ]);
  } catch (e) {
    // otra creación a la vez ganó un índice único («retos_fondeo_abierto» o la inscripción); el lote entero se deshace
    if (String(e).includes("UNIQUE constraint failed: torneos_fondeo.")) throw yaInscrito();
    if (String(e).includes("UNIQUE constraint failed: retos_fondeo.usuario")) throw new ErrorHttp(409, "reto_abierto", "Ya tienes un reto de fondeo a medias");
    throw e;
  }
  if (guardada.meta.changes === 0) await errorTopeSesiones(env.DB, usuario.id);
  const fila: FilaReto = {
    sesion: id, usuario: usuario.id, capital: centimos, estilo, activos: JSON.stringify(activos), saldo: centimos, saldo_dia: centimos,
    dia: null, respondidos: 0, desde: mes.desde, hasta: mes.hasta, ultima: ahora, motivo: null, pct: null, terminada: null, modo,
  };
  const lista = mes.lista.map((s, orden) => ({ setup: s.id, orden, activo: s.activo, momento: s.momento }));
  const vista = zona !== null ? await vistaTorneo(env, torneoNuevo(temporada, zona), usuario.id) : undefined;
  return json(estadoReto(fila, lista, vista), 201);
}

const yaInscrito = () => new ErrorHttp(409, "ya_inscrito", "Ya participas en el competitivo de esta temporada");

/** El reto abierto (cerrado antes por inactividad si toca), para seguirlo desde cualquier dispositivo; 204 si no hay. */
export async function retoActual(env: Env, usuario: Usuario, modo: string | null = null): Promise<Response> {
  exigirRegistrado(usuario);
  if (modo !== null && modo !== "libre" && modo !== "torneo") throw new ErrorHttp(400, "peticion", "Petición no válida");
  const f = await retoAbierto(env.DB, usuario.id, modo ?? "libre");
  if (!f) return new Response(null, { status: 204 });
  const t = f.modo === "torneo" ? await filaTorneo(env.DB, f.sesion) : null;
  return json(estadoReto(f, await listaDeReto(env.DB, f.sesion), t ? await vistaTorneo(env, t, usuario.id) : undefined));
}
