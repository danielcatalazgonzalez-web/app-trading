/**
 * Coste por petición en D1 (auditoría del 2026-11-04, §3.3.1 y §3.3.3; arnés H y V2): con el plan gratuito (5 M de filas
 * leídas al día), una vista no puede costar en proporción a los jugadores, o una sola persona pidiéndola sin parar deja la
 * app sin base de datos hasta las 00:00 UTC. Los totales y los puestos salen de lo guardado, no de contar cada vez.
 */
import { CALIBRACION, MIN_DECISIONES_ACIERTOS, fechaUtc, normalizarApodo, periodoAnterior, periodoDe } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import {
  conApodo, decodificarSub, fila, filaCompeticion, idPrueba, medirFilas, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos, sembrarFilas,
  sembrarReserva, token,
} from "./ayudas";

const N = 1000;
const ahora = Date.now();
const temporada = periodoDe("temporada", ahora).clave;
const anterior = periodoAnterior("temporada", temporada);
const mes = periodoDe("mes", ahora).clave;
const semana = periodoDe("semana", ahora).clave;
const iso = (ms: number) => new Date(ms).toISOString();

/** `N` jugadores con apodo en los tres rankings y en la temporada anterior, y 1.000 en el torneo semanal de esta semana. */
beforeAll(async () => {
  const ids = Array.from({ length: N }, (_, i) => i);
  for (let i = 0; i < ids.length; i += 200) {
    const trozo = ids.slice(i, i + 200);
    const sentencias: D1PreparedStatement[] = [];
    const de = (n: number) => Array.from({ length: Math.ceil(trozo.length / n) }, (_, k) => trozo.slice(k * n, k * n + n));
    for (const t of de(20)) {
      sentencias.push(env.DB.prepare(`INSERT INTO usuarios (id, anonimo, creado, apodo, apodo_normal) VALUES ${t.map(() => "(?, 0, ?, ?, ?)").join(", ")}`)
        .bind(...t.flatMap((k) => [`c${k}`, "2026-09-01T00:00:00Z", `coste${k}`, normalizarApodo(`coste${k}`)])));
    }
    for (const t of de(10)) {
      sentencias.push(env.DB.prepare(`INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima)
                                      VALUES ${t.map(() => "(?, ?, 60, 0.06, ?, ?, ?, ?, 1600)").join(", ")}`)
        .bind(...t.flatMap((k) => [`c${k}`, 1200 + ((k * 7919) % 900), CALIBRACION, iso(ahora), iso(ahora - k * 1000), temporada])));
      sentencias.push(env.DB.prepare(`INSERT INTO aciertos_mes (usuario, mes, decisiones, pct, alcanzado) VALUES ${t.map(() => "(?, ?, ?, ?, ?)").join(", ")}`)
        .bind(...t.flatMap((k) => [`c${k}`, mes, MIN_DECISIONES_ACIERTOS, 40 + ((k * 31) % 50), iso(ahora - k * 1000)])));
      sentencias.push(env.DB.prepare(`INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, alcanzado, puntos) VALUES ${t.map(() => "(?, ?, ?, 'Europe/Madrid', ?, ?, ?)").join(", ")}`)
        .bind(...t.flatMap((k) => [temporada, `c${k}`, `sc${k}`, 10_000_000 + k, iso(ahora - k * 1000), (k * 13) % 40 - 10])));
      sentencias.push(env.DB.prepare(`INSERT INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado) VALUES ${t.map(() => "(?, ?, ?, 1600, 40, ?, ?)").join(", ")}`)
        .bind(...t.flatMap((k) => [`c${k}`, anterior, 1200 + ((k * 7919) % 900), iso(ahora), iso(ahora - k * 1000)])));
      sentencias.push(env.DB.prepare(`INSERT INTO semanal_participantes (semana, usuario, sesion, contestados) VALUES ${t.map(() => "(?, ?, ?, 3)").join(", ")}`)
        .bind(...t.flatMap((k) => [semana, `c${k}`, `ss${k}`])));
    }
    await env.DB.batch(sentencias);
  }
  await env.DB.prepare("INSERT INTO semanales (semana, intento, creado) VALUES (?, 'x', ?)").bind(semana, iso(ahora)).run();
});

/** Un jugador con apodo al final de los tres rankings y de la temporada anterior: el que más cuesta (todos delante). */
async function ultimo() {
  const j = await conApodo();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima) VALUES (?, 900, 60, 0.06, ?, ?, ?, ?, 900)")
      .bind(j.id, CALIBRACION, iso(ahora), iso(ahora), temporada),
    env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, decisiones, pct, alcanzado) VALUES (?, ?, ?, 1, ?)").bind(j.id, mes, MIN_DECISIONES_ACIERTOS, iso(ahora)),
    env.DB.prepare("INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, alcanzado, puntos) VALUES (?, ?, ?, 'Europe/Madrid', 9000000, ?, -50)")
      .bind(temporada, j.id, `sc-${j.id}`, iso(ahora)),
    env.DB.prepare("INSERT INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado) VALUES (?, ?, 900, 1600, 40, ?, ?)")
      .bind(j.id, anterior, iso(ahora), iso(ahora)),
  ]);
  return j;
}

/** Las filas que lee una petición, con la caché de los rankings encendida (en las demás pruebas va apagada). */
async function filasDe(ruta: string, t: string): Promise<number> {
  const m = medirFilas();
  const r = await pedir("GET", ruta, { token: t, entorno: { DB: m.db, SIN_CACHE_RANKINGS: "0" } });
  expect(r.status).toBe(200);
  return m.filas();
}

it("ver un ranking otra vez lee unas pocas filas aunque haya 1.000 jugadores (arnés H: unas 4.200 cada vez)", async () => {
  const j = await ultimo();
  for (const tipo of ["puntuacion", "torneo", "aciertos"]) {
    await filasDe(`/api/rankings/${tipo}`, j.t);   // la primera rehace la clasificación
    expect(await filasDe(`/api/rankings/${tipo}`, j.t)).toBeLessThan(50);
    expect(await filasDe(`/api/rankings/${tipo}/yo`, j.t)).toBeLessThan(50);   // tu fila (Inicio, y el Competitivo en cada decisión)
  }
});

it("el perfil público lee unas pocas filas aunque haya 1.000 jugadores (arnés H: unas 3.100)", async () => {
  const j = await ultimo();
  await filasDe(`/api/perfiles/coste${N / 2}`, j.t);
  expect(await filasDe(`/api/perfiles/coste${N / 2}`, j.t)).toBeLessThan(80);
  expect(await filasDe("/api/yo/rango", j.t)).toBeLessThan(80);   // con las insignias de la temporada anterior
});

it("Competir (GET /api/semanal) no cuenta a todos los participantes de la semana en cada visita", async () => {
  const j = await ultimo();
  expect(await filasDe("/api/semanal", j.t)).toBeLessThan(50);
});

it("el percentil del examen no cuenta todos los exámenes completos de la historia (arnés V2: 2.033 filas con 2.000)", async () => {
  await env.DB.batch(Array.from({ length: 100 }, (_, k) => env.DB.prepare(
    `INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, ventaja)
     SELECT 'ex' || ? || '-' || value, 'c' || (value % ${N}), 'examen', 2, '{}', ?, 30, 'terminada', 1, (value % 300) / 100.0 - 1.5 FROM json_each(?)`,
  ).bind(k, iso(ahora - 86_400_000), JSON.stringify(Array.from({ length: 20 }, (_, i) => i + k * 20)))));
  await retirarCatalogo();
  await sembrarCompletos(Array.from({ length: 30 }, (_, i) => filaCompeticion(700_000 + i, { dificultad: "dificil" })));
  const t = await token();
  const ex = await nuevoExamen(t);
  for (const s of ex.setups) expect((await responder(t, ex.id, s, "compra")).status).toBe(201);
  expect(await filasDe(`/api/sesiones/${ex.id}/revision`, t)).toBeLessThan(500);
});

it("«yo» no recorre todas las respuestas de quien lleva muchas: ese recuento solo le importa al invitado, que no pasa de 20 (medido: 2 filas por respuesta, en cada apertura)", async () => {
  await sembrarFilas(Array.from({ length: 300 }, (_, i) => fila(740_000 + i)));
  const t = await token();
  const usuario = decodificarSub(t);
  const sesion = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 300, 'terminada')")
      .bind(sesion, usuario, iso(ahora - 40 * 86_400_000)),
    env.DB.prepare(`INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada, puntua)
                    SELECT ?, ?, id, 1, 'dudo', 1, -1, ?, 0 FROM setups WHERE activo = 'xauusd' AND id >= ? ORDER BY id LIMIT 300`)
      .bind(usuario, sesion, iso(ahora - 40 * 86_400_000), idPrueba(740_000)),
  ]);
  expect(await filasDe("/api/yo", t)).toBeLessThan(60);
});

it("crear un examen o un duelo no lee la ventana entera del índice si con el principio basta (medido: unas 1.200 y 1.000 filas)", async () => {
  await retirarCatalogo();
  await sembrarFilas(Array.from({ length: 3000 }, (_, i) => filaCompeticion(750_000 + i, { dificultad: i % 3 ? "facil" : "dificil" })));
  await sembrarFilas(Array.from({ length: 3000 }, (_, i) => fila(760_000 + i)));
  const crear = async (ruta: string, t: string, cuerpo?: unknown) => {
    const m = medirFilas();
    const r = await pedir("POST", ruta, { token: t, cuerpo, entorno: { DB: m.db } });
    expect(r.status).toBe(201);
    return m.filas();
  };
  expect(await crear("/api/sesiones", await token(), { tipo: "examen" })).toBeLessThan(600);
  expect(await crear("/api/duelos", (await conApodo()).t)).toBeLessThan(300);
});

it("el resultado del reto diario no cuenta todas las respuestas de sus setups", async () => {
  await sembrarReserva(8, 20, 720_000);
  const t = await token();
  const { sesion, setups } = await (await pedir("POST", "/api/diario", { token: t, cuerpo: { fecha: fechaUtc(ahora) } })).json<{ sesion: string; setups: string[] }>();
  for (const s of setups) expect((await responder(t, sesion, s, "entraria")).status).toBe(201);
  // lo de «los demás»: 200 jugadores más con los 5 setups contestados
  for (let k = 0; k < 200; k += 20) {
    const otros = Array.from({ length: 20 }, (_, i) => `c${k + i}`);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES ${otros.map(() => "(?, ?, 'diario', 1, '{}', ?, 5, 'terminada')").join(", ")}`)
        .bind(...otros.flatMap((u) => [`sd-${u}`, u, iso(ahora)])),
      ...setups.map((s) => env.DB.prepare(`INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES
                                          ${otros.map(() => "(?, ?, ?, 1, 'entraria', 1, -1, ?)").join(", ")}`)
        .bind(...otros.flatMap((u) => [u, `sd-${u}`, s, iso(ahora)]))),
    ]);
  }
  expect(await filasDe(`/api/diario/${fechaUtc(ahora)}/resultado`, t)).toBeLessThan(200);
});

// Sin el índice de respuestas por setup (0017, simulación de carga del 2026-12-07), SQLite prefería empezar por todas
// las sesiones del reto diario de todo el mundo para descontar lo de quien se va: medido en esta prueba, unas 4.600
// filas más con 420 sesiones ajenas.
it("borrar la cuenta no recorre las sesiones del reto diario de todos para descontar lo suyo", async () => {
  await sembrarReserva(8, 20, 730_000);
  const jugarYBorrar = async () => {
    const t = await token();
    const { sesion, setups } = await (await pedir("POST", "/api/diario", { token: t, cuerpo: { fecha: fechaUtc(ahora) } })).json<{ sesion: string; setups: string[] }>();
    for (const s of setups) expect((await responder(t, sesion, s, "entraria")).status).toBe(201);
    const m = medirFilas();
    expect((await pedir("DELETE", "/api/cuenta", { token: t, entorno: { DB: m.db } })).status).toBe(204);
    return m.filas();
  };
  const sinOtras = await jugarYBorrar();
  for (let k = 0; k < 420; k += 30) {   // 420 de los jugadores sembrados; 30 filas de 3 parámetros: D1 admite 100 por sentencia
    const otros = Array.from({ length: 30 }, (_, i) => `c${k + i}`);
    await env.DB.prepare(`INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES ${otros.map(() => "(?, ?, 'diario', 1, '{}', ?, 5, 'terminada')").join(", ")}`)
      .bind(...otros.flatMap((u) => [`sb-${u}`, u, iso(ahora)])).run();
  }
  expect(await jugarYBorrar() - sinOtras).toBeLessThan(420);   // ni una fila por cada sesión ajena
});
