/**
 * Reto de fondeo (spec del hito 7, §5 y §7): crearlo eligiendo el mes, su estado, el cierre por 30 días sin jugar y el
 * cierre en general. El servidor fija la lista al crearlo; la app nunca la recibe ni ve una fecha hasta el final.
 */
import {
  CANDIDATOS_RETO, CAPITALES, type CandidatoReto, DIAS_INACTIVIDAD, DIAS_VENTANA, type MotivoFinal, construirListaReto,
  elegirVentana, iniciosVentanas, pctFinal, posicionDia,
} from "@app/nucleo";
import { z } from "zod";
import { exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";
import { comprobarLimiteSesiones } from "./sesiones";

const DIA_MS = 86_400_000;
const FILAS_POR_INSERT = 33;   // 3 parámetros por fila: 99 (D1 admite 100 por consulta)

export interface EstadoReto {
  id: string; capital: number; estilo: "intradia" | "swing"; activos: string[]; saldo: number; saldoInicioDia: number;
  dia: number; dias: number; hoy: number; hoyTotal: number; respondidos: number; total: number; setupActual: string | null;
}

export interface FilaReto {
  sesion: string; usuario: string; capital: number; estilo: "intradia" | "swing"; activos: string; saldo: number; saldo_dia: number;
  dia: string | null; respondidos: number; desde: string; hasta: string; ultima: string; motivo: MotivoFinal | null; pct: number | null;
  terminada: string | null;
}

export interface SetupLista { setup: string; orden: number; activo: string; momento: string }

const PeticionReto = z.strictObject({
  capital: z.number().refine((c) => (CAPITALES as readonly number[]).includes(c)),
  estilo: z.enum(["intradia", "swing"]),
  activos: z.array(z.string().regex(/^[a-z0-9]{3,12}$/)).max(10),
});

const COLUMNAS_RETO = `f.sesion, f.usuario, f.capital, f.estilo, f.activos, f.saldo, f.saldo_dia, f.dia, f.respondidos, f.desde,
  f.hasta, f.ultima, f.motivo, f.pct, f.terminada`;

const azar = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const semilla = () => crypto.getRandomValues(new Uint32Array(1))[0];
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const finVentana = (inicio: string) => iso(Date.parse(inicio) + DIAS_VENTANA * DIA_MS);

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

/** El reto abierto del usuario. Si lleva 30 días sin jugarse, lo cierra como abandonado y devuelve null. */
export async function retoAbierto(db: D1Database, usuarioId: string): Promise<FilaReto | null> {
  const f = await db.prepare(
    `SELECT ${COLUMNAS_RETO} FROM sesiones s JOIN retos_fondeo f ON f.sesion = s.id
     WHERE s.usuario = ? AND s.tipo = 'fondeo' AND s.estado = 'en_curso'`,
  ).bind(usuarioId).first<FilaReto>();
  if (!f) return null;
  if (f.motivo !== null) {   // un cierre que se cortó a medias: se termina
    await db.batch(cierreDeSesion(db, f.sesion, f.usuario, f.terminada ?? new Date().toISOString()));
    return null;
  }
  const cierre = caducado(f, Date.now());
  if (cierre) {
    await cerrarReto(db, f, "abandonado", f.saldo, cierre);
    return null;
  }
  return f;
}

/** Lo que ve la app: saldo, «Día 7 de 22 · 3 de 5 hoy» y el setup que toca. Ninguna fecha. */
export function estadoReto(f: FilaReto, lista: SetupLista[]): EstadoReto {
  const posicion = posicionDia(lista.map((s) => s.momento), f.respondidos);
  // si el que toca es de un día nuevo, el día empieza con el saldo actual (como en aplicarDecision)
  const diaActual = lista[f.respondidos]?.momento.slice(0, 10);
  const saldoInicioDia = !f.motivo && f.dia !== null && diaActual !== undefined && diaActual > f.dia ? f.saldo : f.saldo_dia;
  return {
    id: f.sesion, capital: f.capital, estilo: f.estilo, activos: JSON.parse(f.activos) as string[], saldo: f.saldo, saldoInicioDia,
    ...posicion, respondidos: f.respondidos, total: lista.length, setupActual: f.motivo ? null : lista[f.respondidos]?.setup ?? null,
  };
}

interface FilaCandidata { id: string; activo: string; momento: string; cierre: number; visto: number; en_examen: number }

/**
 * El mes del reto (§5): 12 ventanas de 30 días al azar; en cada una, la lista sin vistos, sin los del examen abierto,
 * sin solapes y con 5 por día como mucho. Gana la de menos vistos con 20 setups o más. Null si no hay ninguna.
 */
async function elegirMes(db: D1Database, usuarioId: string, activos: string[], estilo: string):
    Promise<{ lista: CandidatoReto[]; desde: string; hasta: string } | null> {
  const enActivos = activos.map(() => "?").join(", ");
  const rango = await db.prepare(
    `SELECT MIN(momento) AS primera, MAX(momento) AS ultima FROM setups INDEXED BY setups_fondeo
     WHERE reserva = 0 AND activo IN (${enActivos}) AND estilo = ? AND momento IS NOT NULL AND cierre IS NOT NULL`,
  ).bind(...activos, estilo).first<{ primera: string | null; ultima: string | null }>();
  if (!rango?.primera || !rango.ultima) return null;
  const examen = await db.prepare("SELECT id FROM sesiones WHERE usuario = ? AND tipo = 'examen' AND estado = 'en_curso'")
    .bind(usuarioId).first<{ id: string }>();
  const inicios = iniciosVentanas(rango.primera, rango.ultima, CANDIDATOS_RETO, azar);
  const respuestas = await db.batch<FilaCandidata>(inicios.map((inicio) => db.prepare(
    `SELECT s.id, s.activo, s.momento, s.cierre,
            EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = ? AND r.setup = s.id) AS visto,
            EXISTS (SELECT 1 FROM sesion_setups x WHERE x.sesion = ? AND x.setup = s.id) AS en_examen
     FROM setups s INDEXED BY setups_fondeo
     WHERE s.reserva = 0 AND s.activo IN (${enActivos}) AND s.estilo = ? AND s.momento >= ? AND s.momento < ? AND s.cierre IS NOT NULL
     ORDER BY s.momento`,
  ).bind(usuarioId, examen?.id ?? "", ...activos, estilo, inicio, finVentana(inicio))));
  const ventanas = respuestas.map(({ results }) => {
    const excluidos = new Set(results.filter((f) => f.visto || f.en_examen).map((f) => f.id));
    const candidatos = results.map(({ id, activo, momento, cierre }) => ({ id, activo, momento, cierre }));
    return { lista: construirListaReto(candidatos, excluidos, semilla()), vistos: results.filter((f) => f.visto).length };
  });
  const elegida = elegirVentana(ventanas, azar);
  if (elegida === null) return null;
  return { lista: ventanas[elegida].lista, desde: inicios[elegida], hasta: finVentana(inicios[elegida]) };
}

export async function crearReto(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const datos = PeticionReto.safeParse(await leerJson(request));
  const activos = datos.success ? [...new Set(datos.data.activos)] : [];
  if (!datos.success || activos.length < 1 || activos.length > 3) throw new ErrorHttp(400, "peticion", "Petición no válida");
  const { capital, estilo } = datos.data;
  if (await retoAbierto(env.DB, usuario.id)) throw new ErrorHttp(409, "reto_abierto", "Ya tienes un reto de fondeo a medias");
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const ahora = new Date().toISOString();
  const filtros = JSON.stringify({ activos, estilos: [estilo] });
  const mes = await elegirMes(env.DB, usuario.id, activos, estilo);
  if (!mes) {
    // como en el examen: el intento se apunta como una sesión vacía y terminada, así cuenta para el tope
    await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, estado) VALUES (?, ?, 'entrenamiento', 1, ?, ?, 'terminada')")
      .bind(crypto.randomUUID(), usuario.id, filtros, ahora).run();
    throw new ErrorHttp(422, "sin_meses", "No quedan meses con setups sin ver para esos activos; prueba con otros");
  }
  const id = crypto.randomUUID();
  const centimos = capital * 100;
  const inserciones: D1PreparedStatement[] = [];
  for (let i = 0; i < mes.lista.length; i += FILAS_POR_INSERT) {
    const trozo = mes.lista.slice(i, i + FILAS_POR_INSERT);
    inserciones.push(env.DB.prepare(`INSERT INTO sesion_setups (sesion, setup, orden) VALUES ${trozo.map(() => "(?, ?, ?)").join(", ")}`)
      .bind(...trozo.flatMap((s, k) => [id, s.id, i + k])));
  }
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, ?, ?, ?)")
        .bind(id, usuario.id, filtros, ahora, mes.lista.length),
      ...inserciones,
      env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, usuario.id, centimos, estilo, JSON.stringify(activos), centimos, centimos, mes.desde, mes.hasta, ahora),
    ]);
  } catch (e) {
    // otra creación a la vez ganó el índice único «retos_fondeo_abierto»; el lote entero se deshace
    if (String(e).includes("UNIQUE constraint failed: retos_fondeo.usuario")) throw new ErrorHttp(409, "reto_abierto", "Ya tienes un reto de fondeo a medias");
    throw e;
  }
  const fila: FilaReto = {
    sesion: id, usuario: usuario.id, capital: centimos, estilo, activos: JSON.stringify(activos), saldo: centimos, saldo_dia: centimos,
    dia: null, respondidos: 0, desde: mes.desde, hasta: mes.hasta, ultima: ahora, motivo: null, pct: null, terminada: null,
  };
  const lista = mes.lista.map((s, orden) => ({ setup: s.id, orden, activo: s.activo, momento: s.momento }));
  return json(estadoReto(fila, lista), 201);
}

/** El reto abierto (cerrado antes por inactividad si toca), para seguirlo desde cualquier dispositivo; 204 si no hay. */
export async function retoActual(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const f = await retoAbierto(env.DB, usuario.id);
  if (!f) return new Response(null, { status: 204 });
  return json(estadoReto(f, await listaDeReto(env.DB, f.sesion)));
}
