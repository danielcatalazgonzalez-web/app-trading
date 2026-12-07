/**
 * Jugar el reto de fondeo (spec del hito 7, §6 y §7): una decisión por setup, en orden, con el saldo que calcula el
 * servidor. El «después» llega recortado y sin el lado contrario a la estrategia (decisión 2 del plan).
 */
import {
  type MotivoFinal, type PasoReto, type ResultadoLado, type SetupDespues, aplicarDecision, fechaLocal, pctFinal, recortarVelas, riesgoValido,
  recorteDespues, repetirReto,
} from "@app/nucleo";
import { exigirRegistrado } from "./acceso";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import {
  type EstadoReto, type FilaReto, type SetupLista, caducado, cerrarReto, cierreDeSesion, estadoReto, filaDeReto, listaDeReto, vistaTorneo,
} from "./fondeo";
import { ErrorHttp, ID_SESION, json } from "./http";
import { bajoLosTopes, errorDeTope } from "./limites";
import { puntuarPendientes } from "./puntuacion";
import type { DatosSetupSesion } from "./setups";
import { type FilaTorneo, cerrarSiAcabo, filaTorneo, sentenciasJugadaTorneo } from "./torneo";

export interface ResultadoReto { v: 1; id: string; velas: SetupDespues["velas"]; direccion: "compra" | "venta"; resultado: ResultadoLado }
export interface RespuestaReto {
  despues: ResultadoReto; r: number; cambio: number; reto: EstadoReto; final?: { motivo: MotivoFinal; pct: number };
  riesgo: number | null;   // el guardado: nulo = «No entraría». En el 409 «respondido» manda sobre lo que se pulsó
  puntos?: number | null;  // solo en el 409 «respondido»: los guardados de ese setup (el fondeo no puntúa: null)
}

const cerrado = () => new ErrorHttp(409, "reto_cerrado", "Este reto ya está cerrado");
const respondido = (cuerpo: RespuestaReto) => new ErrorHttp(409, "respondido", "Este setup ya está respondido", {}, { ...cuerpo });
const conFinal = (f: FilaReto) => (f.motivo ? { final: { motivo: f.motivo, pct: f.pct ?? 0 } } : {});

/**
 * Las decisiones del reto en su orden, listas para repetirlas con `repetirReto`. El día de cada una es el del mes del
 * setup; en el torneo (con su `zona`), el del jugador cuando respondió, como al jugarla.
 */
export async function pasosDeReto(db: D1Database, sesion: string, zona: string | null = null): Promise<{ setup: string; paso: PasoReto; puntos: number | null }[]> {
  const { results } = await db.prepare(
    `SELECT r.setup, r.riesgo, r.r_compra, r.r_venta, r.puntos, r.creada, st.direccion, st.momento
     FROM respuestas r JOIN sesion_setups ss ON ss.sesion = r.sesion AND ss.setup = r.setup JOIN setups st ON st.id = r.setup
     WHERE r.sesion = ? ORDER BY ss.orden`,
  ).bind(sesion).all<{ setup: string; riesgo: number | null; r_compra: number; r_venta: number; puntos: number | null; creada: string;
    direccion: string; momento: string }>();
  return results.map((f) => ({
    setup: f.setup, puntos: f.puntos,
    paso: { riesgo: f.riesgo, r: f.direccion === "compra" ? f.r_compra : f.r_venta,
            dia: zona === null ? f.momento.slice(0, 10) : fechaLocal(zona, Date.parse(f.creada)) },
  }));
}

/** El «después» que se puede enseñar: hasta que empieza el siguiente setup del mismo activo, y solo el lado de la estrategia. */
function recortado(despues: SetupDespues, lista: SetupLista[], setup: string, direccion: "compra" | "venta"): ResultadoReto {
  const i = lista.findIndex((s) => s.setup === setup);
  const siguiente = lista.slice(i + 1).find((s) => s.activo === lista[i].activo) ?? null;
  return { v: 1, id: setup, velas: recortarVelas(despues.velas, recorteDespues(lista[i], siguiente)), direccion, resultado: despues[direccion] };
}

export async function despuesDeReto(env: Env, lista: SetupLista[], setup: string, direccion: "compra" | "venta"): Promise<ResultadoReto> {
  return recortado(await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`), lista, setup, direccion);
}

/**
 * Lo que se devolvió la primera vez para ese setup: el cambio sale de repetir las decisiones (siempre da lo mismo), y
 * los puntos, de lo guardado.
 */
async function respuestaGuardada(env: Env, f: FilaReto, lista: SetupLista[], setup: string, direccion: "compra" | "venta"): Promise<RespuestaReto> {
  const t = f.modo === "torneo" ? await filaTorneo(env.DB, f.sesion) : null;
  const pasos = await pasosDeReto(env.DB, f.sesion, t?.zona ?? null);
  const { cambios } = repetirReto(f.capital / 100, pasos.map((p) => p.paso), f.modo !== "torneo");
  const i = pasos.findIndex((p) => p.setup === setup);
  return { despues: await despuesDeReto(env, lista, setup, direccion), r: pasos[i].paso.r, cambio: cambios[i] ?? 0,
           reto: estadoReto(f, lista, t ? await vistaTorneo(env, t, f.usuario) : undefined), ...conFinal(f), riesgo: pasos[i].paso.riesgo,
           puntos: pasos[i].puntos };
}

const temporadaCerrada = () => new ErrorHttp(409, "temporada_cerrada", "La temporada del torneo ya ha terminado");

export async function responderReto(env: Env, usuario: Usuario, datos: DatosSetupSesion, setup: string, decision: string,
                                    riesgo: number | undefined): Promise<Response> {
  exigirRegistrado(usuario);
  const entra = decision === "entraria";
  const valido = entra ? typeof riesgo === "number" && riesgoValido(riesgo) : riesgo === undefined;
  if ((!entra && decision !== "no_entraria") || !valido) throw new ErrorHttp(400, "peticion", "Decisión no válida para el reto");
  let f = await filaDeReto(env.DB, datos.id);
  if (!f) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const torneo = f.modo === "torneo";
  if (entra && torneo && !riesgoValido(riesgo!, "torneo")) throw new ErrorHttp(400, "peticion", "En el torneo, el riesgo va del 0,25 % al 2 %");
  const t = torneo ? await filaTorneo(env.DB, f.sesion) : null;
  const lista = await listaDeReto(env.DB, f.sesion);
  const ahora = Date.now();
  // el torneo no caduca por inactividad, pero termina con su temporada (decisión 11 del plan)
  if (torneo && await cerrarSiAcabo(env.DB, f, ahora, t)) throw temporadaCerrada();
  const cierre = f.motivo || torneo ? null : caducado(f, ahora);
  if (cierre) {   // una pestaña que lleva más de 30 días abierta: la jugada no cuenta
    await cerrarReto(env.DB, f, "abandonado", f.saldo, cierre);
    throw cerrado();
  }
  const yaRespondido = async (sesion: string) =>
    !!await env.DB.prepare("SELECT 1 AS si FROM respuestas WHERE sesion = ? AND setup = ?").bind(sesion, setup).first();
  if (await yaRespondido(f.sesion)) throw respondido(await respuestaGuardada(env, f, lista, setup, datos.direccion));
  if (f.motivo) throw cerrado();
  if (datos.orden !== f.respondidos) throw new ErrorHttp(409, "fuera_de_turno", "Este no es el setup que toca");

  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const r = despues[datos.direccion].r;
  const riesgoAplicado = entra ? Math.round(riesgo! * 100) / 100 : null;   // 0,15000000000000002 → 0,15
  // el día del límite diario: en el libre, el del mes del setup; en el torneo, el del jugador (su fecha de hoy)
  const dia = t ? fechaLocal(t.zona, ahora) : lista[datos.orden].momento.slice(0, 10);
  const paso = aplicarDecision({ capital: f.capital, saldo: f.saldo, saldoDia: f.saldo_dia, dia: f.dia, respondidos: f.respondidos },
                               { riesgo: riesgoAplicado, r, dia }, !torneo);
  const { estado, cambio } = paso;
  const final: MotivoFinal | null = paso.final ?? (estado.respondidos === lista.length ? "fin_mes" : null);
  const pct = final ? pctFinal(estado.saldo, f.capital) : null;
  const momento = new Date(ahora).toISOString();
  // Avance condicional: de dos peticiones a la vez con el mismo estado, solo una guarda la respuesta y mueve el reto. El
  // cierre de la sesión y la cuenta del torneo van en el mismo lote: si algo falla, no queda nada a medias. Los topes de
  // respuestas van dentro del INSERT (auditoría del 2026-11-04, §3.2.5), y el reto solo avanza si esta respuesta se guardó.
  const topes = bajoLosTopes(usuario.id, ahora);
  const resultados = await env.DB.batch<FilaTorneo>([
    env.DB.prepare(
      // ya en «no puntúa» (0): el fondeo se revela en el acto y nunca puntúa, y así no pasa por el índice de pendientes
      `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada, riesgo, puntua)
       SELECT ?, ?, ?, 1, ?, ?, ?, ?, ?, 0 WHERE EXISTS (SELECT 1 FROM retos_fondeo WHERE sesion = ? AND respondidos = ? AND motivo IS NULL)
         AND ${topes.sql}
       ON CONFLICT (sesion, setup) DO NOTHING`,
    ).bind(usuario.id, f.sesion, setup, decision, despues.compra.r, despues.venta.r, momento, riesgoAplicado, f.sesion, f.respondidos,
           ...topes.valores),
    env.DB.prepare(
      `UPDATE retos_fondeo SET saldo = ?, saldo_dia = ?, dia = ?, respondidos = respondidos + 1, ultima = ?, motivo = ?, pct = ?, terminada = ?
       WHERE sesion = ? AND respondidos = ? AND motivo IS NULL
         AND EXISTS (SELECT 1 FROM respuestas WHERE sesion = ? AND setup = ? AND creada = ?)`,
    ).bind(estado.saldo, estado.saldoDia, estado.dia, momento, final, pct, final ? momento : null, f.sesion, f.respondidos, f.sesion, setup, momento),
    ...(final ? cierreDeSesion(env.DB, f.sesion, f.usuario, momento) : []),
    ...(t ? sentenciasJugadaTorneo(env.DB, f.sesion, t, entra, estado.saldo, final, ahora, { respondidos: f.respondidos + 1, ultima: momento }) : []),
  ]);
  if (resultados[1].meta.changes === 0) {   // otra petición (otro dispositivo) se adelantó, o saltó un tope
    f = (await filaDeReto(env.DB, f.sesion))!;
    if (await yaRespondido(f.sesion)) throw respondido(await respuestaGuardada(env, f, lista, setup, datos.direccion));
    if (f.motivo) throw cerrado();
    if (f.respondidos !== datos.orden) throw new ErrorHttp(409, "fuera_de_turno", "Este no es el setup que toca");
    await errorDeTope(env.DB, usuario.id);   // nadie se adelantó: no la guardó un tope
  }
  const cuenta = t ? resultados.at(-1)?.results[0] ?? t : null;   // la cuenta del torneo como quedó
  await puntuarPendientes(env.DB, usuario, ahora);   // el fondeo no puntúa (spec del 2026-10-29, §4.2): resuelve lo pendiente de otros modos
  const nueva: FilaReto = { ...f, saldo: estado.saldo, saldo_dia: estado.saldoDia, dia: estado.dia, respondidos: estado.respondidos,
                            ultima: momento, motivo: final, pct, terminada: final ? momento : null };
  const vista = cuenta ? await vistaTorneo(env, cuenta, usuario.id, ahora) : undefined;
  const cuerpo: RespuestaReto = { despues: recortado(despues, lista, setup, datos.direccion), r, cambio, reto: estadoReto(nueva, lista, vista),
                                  ...conFinal(nueva), riesgo: riesgoAplicado };
  return json(cuerpo, 201);
}

/**
 * Abandonar = no superado con el % que llevaba (§2); en el torneo, la cuenta queda perdida, vaya como vaya (spec del
 * hito 8, §8.2), salvo que su temporada ya hubiera acabado. Idempotente: un reto ya cerrado devuelve su final.
 */
export async function abandonarReto(env: Env, usuario: Usuario, id: string): Promise<Response> {
  exigirRegistrado(usuario);
  if (!ID_SESION.test(id)) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  let f = await filaDeReto(env.DB, id);
  if (!f || f.usuario !== usuario.id) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const torneo = f.modo === "torneo";
  if (torneo) await cerrarSiAcabo(env.DB, f, Date.now());
  f = await filaDeReto(env.DB, id);
  // si se cuela una decisión entre leer y cerrar, se vuelve a leer y se cierra con su saldo
  for (let intento = 0; f && !f.motivo && intento < 3; intento++) {
    // si ya había caducado, terminó al caducar, como lo habría cerrado retoAbierto (el torneo no caduca)
    const ahora = Date.now();
    const cierre = (torneo ? null : caducado(f, ahora)) ?? new Date(ahora).toISOString();
    if (await cerrarReto(env.DB, f, "abandonado", f.saldo, cierre)) break;   // en el torneo, también pierde la cuenta
    f = await filaDeReto(env.DB, id);
  }
  f = (await filaDeReto(env.DB, id))!;
  return json({ final: { motivo: f.motivo, pct: f.pct } });
}
