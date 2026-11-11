import { normalizarApodo, periodoAnterior, periodoDe, periodoDeClave, rangoDe } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { tareaProgramada } from "../src/avisos";
import type { Ranking } from "../src/rankings";
import { pedir, token, vaciarTablasRangos } from "./ayudas";

beforeEach(vaciarTablasRangos);

const DIA_MS = 86_400_000;
const hace = (dias: number) => new Date(Date.now() - dias * DIA_MS).toISOString();
let n = 0;

/** Un usuario registrado con apodo (o sin él, u oculto) y su token. */
async function jugador(o: { apodo?: string | null; oculto?: boolean } = {}) {
  const id = crypto.randomUUID();
  const t = await token({ sub: id });
  const apodo = o.apodo === undefined ? `jug${++n}x${Math.floor(Math.random() * 1e6)}` : o.apodo;
  await env.DB.prepare("UPDATE usuarios SET apodo = ?2, apodo_normal = ?3, oculto = ?4 WHERE id = ?1")
    .bind(id, apodo, apodo === null ? null : normalizarApodo(apodo), o.oculto ? 1 : 0).run();
  return { id, t, apodo };
}

/** La temporada en curso: el ranking de Puntuación es de la temporada (spec del hito 9, §5.4). */
const TEMPORADA = periodoDe("temporada", Date.now()).clave;

const puntuar = (id: string, puntuacion: number, o: { partidas?: number; ultima?: string; alcanzado?: string } = {}) =>
  env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada) VALUES (?, ?, 60, 0.06, ?, ?, ?, ?)")
    .bind(id, puntuacion, o.partidas ?? 50, o.ultima ?? hace(1), o.alcanzado ?? hace(1), TEMPORADA).run();

const ranking = async (t: string, tipo: string, periodo = "actual", entorno?: Record<string, unknown>) => {
  const r = await pedir("GET", `/api/rankings/${tipo}?periodo=${periodo}`, { token: t, ...(entorno ? { entorno } : {}) });
  return { estado: r.status, cuerpo: r.status === 200 ? await r.json<Ranking>() : null };
};

it("ordena por la cifra y, en los empates, va delante quien llegó antes", async () => {
  const [a, b, c] = [await jugador(), await jugador(), await jugador()];
  await puntuar(a.id, 1700);
  await puntuar(b.id, 1650, { alcanzado: hace(2) });
  await puntuar(c.id, 1650, { alcanzado: hace(5) });
  const { cuerpo } = await ranking(b.t, "puntuacion");
  expect(cuerpo!.filas.map((f) => [f.puesto, f.apodo, f.cifra])).toEqual([[1, a.apodo, 1700], [2, c.apodo, 1650], [3, b.apodo, 1650]]);
  expect(cuerpo!.tu).toEqual({ puesto: 3, total: 3, cifra: 1650, motivo: null });
  expect([cuerpo!.periodo, cuerpo!.cierra]).toEqual([TEMPORADA, new Date(periodoDeClave("temporada", TEMPORADA).fin).toISOString()]);
});

it("los ocultos y los que no tienen apodo no salen ni cuentan; ellos ven el puesto que tendrían", async () => {
  const [visible, oculto, sinApodo] = [await jugador(), await jugador({ oculto: true }), await jugador({ apodo: null })];
  await puntuar(visible.id, 1700);
  await puntuar(oculto.id, 1800);
  await puntuar(sinApodo.id, 1750);
  const deVisible = (await ranking(visible.t, "puntuacion")).cuerpo!;
  expect(deVisible.filas.map((f) => f.apodo)).toEqual([visible.apodo]);
  expect(deVisible.tu).toMatchObject({ puesto: 1, total: 1, motivo: null });
  expect((await ranking(oculto.t, "puntuacion")).cuerpo!.tu).toEqual({ puesto: 1, total: 2, cifra: 1800, motivo: "oculto" });
  expect((await ranking(sinApodo.t, "puntuacion")).cuerpo!.tu).toEqual({ puesto: 1, total: 2, cifra: 1750, motivo: "sin_apodo" });
});

it("requisitos de la puntuación: calibración terminada y haber jugado en 30 días", async () => {
  const [nuevo, inactivo] = [await jugador(), await jugador()];
  await puntuar(nuevo.id, 1600, { partidas: 7 });
  await puntuar(inactivo.id, 1600, { ultima: hace(31) });
  const deNuevo = (await ranking(nuevo.t, "puntuacion")).cuerpo!;
  expect(deNuevo.filas).toEqual([]);
  expect(deNuevo.tu).toEqual({ puesto: null, total: 0, cifra: 1600, motivo: "calibrando", falta: 13 });
  expect((await ranking(inactivo.t, "puntuacion")).cuerpo!.tu).toMatchObject({ puesto: null, motivo: "inactivo" });
  const sinFila = await jugador();
  expect((await ranking(sinFila.t, "puntuacion")).cuerpo!.tu).toMatchObject({ motivo: "calibrando", falta: 20 });
});

it("Leyenda: solo los 10 primeros que sean al menos Experto", async () => {
  const jugadores = [];
  for (let i = 0; i < 12; i++) {
    const j = await jugador();
    await puntuar(j.id, 2300 - i * 20);   // todos por encima de Experto
    jugadores.push(j);
  }
  const otro = await jugador();
  await puntuar(otro.id, 1500);
  const { cuerpo } = await ranking(otro.t, "puntuacion");
  expect(cuerpo!.filas.map((f) => !!f.leyenda)).toEqual([...Array(10).fill(true), false, false, false]);
  const rango = await (await pedir("GET", "/api/yo/rango", { token: jugadores[0].t })).json<{ leyenda: boolean }>();
  expect(rango.leyenda).toBe(true);
  expect((await (await pedir("GET", "/api/yo/rango", { token: jugadores[11].t })).json<{ leyenda: boolean }>()).leyenda).toBe(false);
});

it("Leyenda sale de la puntuación que se enseña, la redondeada: a medio punto del corte, la lista y «Tu rango» dicen lo mismo", async () => {
  expect(rangoDe(1887).rango).toBe("experto");
  expect(rangoDe(1886.6).rango).toBe("avanzado");
  const j = await jugador();
  await puntuar(j.id, 1886.6);   // se enseña 1887
  const { cuerpo } = await ranking(j.t, "puntuacion");
  expect(cuerpo!.filas[0]).toMatchObject({ apodo: j.apodo, cifra: 1887, leyenda: true });
  expect((await (await pedir("GET", "/api/yo/rango", { token: j.t })).json<{ leyenda: boolean }>()).leyenda).toBe(true);
});

it("competitivo: ordena por puntos (rentabilidad − ½ caída), el perdido no sale y al cerrar hacen falta 50 setups en 10 días", async () => {
  const actual = periodoDe("temporada", Date.now()).clave;
  const anterior = periodoAnterior("temporada", actual);
  const [a, b, c, d] = [await jugador(), await jugador(), await jugador(), await jugador()];
  const fila = (usuario: string, temporada: string, saldo: number, caida: number, dias: number, setups: number, estado: string) =>
    env.DB.prepare(`INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, dias, estado, alcanzado, setups, caida, puntos)
                    VALUES (?, ?, ?, 'UTC', ?, ?, ?, ?, ?, ?, ROUND((? - 10000000) / 100000.0 - ? / 2.0, 2))`)
      .bind(temporada, usuario, crypto.randomUUID(), saldo, dias, estado, hace(1), setups, caida, saldo, caida).run();
  await fila(a.id, actual, 11_500_000, 9, 3, 20, "en_curso");    // +15 % − 4,5 = 10,5
  await fila(d.id, actual, 11_200_000, 2, 2, 8, "en_curso");     // +12 % − 1 = 11: gana con menos rentabilidad
  await fila(b.id, actual, 11_000_000, 0, 4, 30, "perdida");
  await fila(a.id, anterior, 10_800_000, 0, 12, 60, "terminada");
  await fila(c.id, anterior, 11_500_000, 0, 12, 49, "terminada");   // 10 días pero 49 setups
  await fila(d.id, anterior, 11_500_000, 0, 9, 80, "terminada");    // 80 setups pero 9 días
  const ahora = (await ranking(c.t, "torneo")).cuerpo!;
  expect(ahora.filas).toEqual([
    { puesto: 1, apodo: d.apodo, cifra: 11, pct: 12, caida: 2, dias: 2, setups: 8, estado: "en_curso" },
    { puesto: 2, apodo: a.apodo, cifra: 10.5, pct: 15, caida: 9, dias: 3, setups: 20, estado: "en_curso" },
  ]);
  expect(ahora.tu).toMatchObject({ motivo: "sin_participar" });
  expect((await ranking(a.t, "torneo")).cuerpo!.tu).toEqual({ puesto: 2, total: 2, cifra: 10.5, motivo: null, pct: 15, caida: 9, dias: 3, setups: 20 });
  expect((await ranking(b.t, "torneo")).cuerpo!.tu).toMatchObject({ motivo: "perdida" });
  const antes = (await ranking(c.t, "torneo", "anterior")).cuerpo!;
  expect(antes.filas.map((f) => f.apodo)).toEqual([a.apodo]);
  expect(antes.tu).toEqual({ puesto: null, total: 1, cifra: 15, motivo: "no_clasificado", pct: 15, caida: 0, dias: 12, setups: 49 });
  expect((await ranking(d.t, "torneo", "anterior")).cuerpo!.tu).toMatchObject({ motivo: "no_clasificado", dias: 9, setups: 80 });
  expect(antes.periodo).toBe(anterior);
});

it("una cuenta borrada sale en los periodos cerrados como «Cuenta borrada» (apodo null)", async () => {
  const mesAnterior = periodoAnterior("mes", periodoDe("mes", Date.now()).clave);
  const j = await jugador();
  await env.DB.prepare(`INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado)
                        VALUES (NULL, ?, 70, 120, 58.33, ?), (?, ?, 64, 120, 53.33, ?)`)
    .bind(mesAnterior, hace(40), j.id, mesAnterior, hace(40)).run();
  const { cuerpo } = await ranking(j.t, "aciertos", "anterior");
  expect(cuerpo!.filas).toEqual([{ puesto: 1, apodo: null, cifra: 58.33 }, { puesto: 2, apodo: j.apodo, cifra: 53.33 }]);
  expect(cuerpo!.tu).toMatchObject({ puesto: 2, total: 2 });
});

it("% de aciertos: ordena por el %, y hacen falta 90 decisiones de examen en el mes (spec del 2026-10-29, §4.4)", async () => {
  const mes = periodoDe("mes", Date.now()).clave;
  const [a, b, c, sinFila] = [await jugador(), await jugador(), await jugador(), await jugador()];
  const fila = (usuario: string, buenas: number, decisiones: number) => env.DB.prepare(
    "INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado) VALUES (?, ?, ?, ?, ROUND(100.0 * ?3 / ?4, 2), ?)",
  ).bind(usuario, mes, buenas, decisiones, hace(1)).run();
  await fila(a.id, 40, 90);    // 44,44 %
  await fila(b.id, 54, 120);   // 45 %
  await fila(c.id, 60, 89);    // 67,42 %, pero le falta una decisión
  const { cuerpo } = await ranking(c.t, "aciertos");
  expect(cuerpo!.filas.map((f) => [f.apodo, f.cifra])).toEqual([[b.apodo, 45], [a.apodo, 44.44]]);
  expect(cuerpo!.tu).toEqual({ puesto: null, total: 2, cifra: 67.42, motivo: "faltan_decisiones", falta: 1 });
  expect((await ranking(sinFila.t, "aciertos")).cuerpo!.tu).toMatchObject({ motivo: "faltan_decisiones", falta: 90 });
});

it("los 100 primeros y tu fila, aunque estés más abajo", async () => {
  const yo = await jugador();
  const valores: string[] = [];
  const params: unknown[] = [];
  for (let i = 0; i < 129; i++) {
    const id = crypto.randomUUID();
    const apodo = `masa${i}x${Math.floor(Math.random() * 1e6)}`;
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado, apodo, apodo_normal) VALUES (?, 0, ?, ?, ?)").bind(id, hace(1), apodo, apodo).run();
    valores.push("(?, ?, 60, 0.06, 50, ?, ?, ?)");
    params.push(id, i < 119 ? 1900 - i : 1700 - i, hace(1), hace(1), TEMPORADA);
    if (valores.length === 20 || i === 128) {
      await env.DB.prepare(`INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada) VALUES ${valores.join(", ")}`)
        .bind(...params).run();
      valores.length = 0;
      params.length = 0;
    }
  }
  await puntuar(yo.id, 1750);   // por debajo de los 119 primeros
  const { cuerpo } = await ranking(yo.t, "puntuacion");
  expect(cuerpo!.filas).toHaveLength(100);
  expect(cuerpo!.tu).toMatchObject({ puesto: 120, total: 130, motivo: null });
});

it("con la caché, la lista se repite en 5 minutos pero tu fila no", async () => {
  const mes = periodoDe("mes", Date.now()).clave;
  await caches.default.delete(new Request(`https://rankings.interno/aciertos/${mes}/abierto`));
  const [a, b] = [await jugador(), await jugador()];
  const fila = (id: string, pct: number) => env.DB.prepare(
    `INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado) VALUES (?, ?, 45, 90, ?, ?)
     ON CONFLICT (usuario, mes) DO UPDATE SET pct = excluded.pct`).bind(id, mes, pct, hace(1)).run();
  await fila(a.id, 50);
  await fila(b.id, 40);
  const conCache = { SIN_CACHE_RANKINGS: undefined };
  const primera = (await ranking(b.t, "aciertos", "actual", conCache)).cuerpo!;
  expect(primera.filas.map((f) => f.apodo)).toEqual([a.apodo, b.apodo]);
  await fila(b.id, 60);
  const segunda = (await ranking(b.t, "aciertos", "actual", conCache)).cuerpo!;
  expect(segunda.filas.map((f) => f.apodo)).toEqual([a.apodo, b.apodo]);   // la lista de antes
  expect(segunda.tu).toMatchObject({ puesto: 1, cifra: 60 });                 // tu fila, al momento
  expect((await ranking(b.t, "aciertos")).cuerpo!.filas.map((f) => f.apodo)).toEqual([b.apodo, a.apodo]);   // sin caché
});

// revisión final de la auditoría del 2026-11-04: la caché guardaba el apodo de quien borró su cuenta, sin plazo
it("borrar la cuenta vacía las clasificaciones guardadas: el apodo de quien se fue no se queda en la base de datos", async () => {
  const mes = periodoDe("mes", Date.now()).clave;
  const [a, b] = [await jugador(), await jugador()];
  await env.DB.prepare(`INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado) VALUES (?1, ?3, 45, 90, 50, ?4), (?2, ?3, 45, 90, 40, ?4)`)
    .bind(a.id, b.id, mes, hace(1)).run();
  expect((await ranking(b.t, "aciertos", "actual", { SIN_CACHE_RANKINGS: undefined })).cuerpo!.filas.map((f) => f.apodo)).toEqual([a.apodo, b.apodo]);
  const conApodo = () => env.DB.prepare("SELECT COUNT(*) AS n FROM clasificaciones WHERE datos LIKE ?").bind(`%${a.apodo}%`).first<{ n: number }>();
  expect((await conApodo())!.n).toBe(1);
  expect((await pedir("DELETE", "/api/cuenta", { token: a.t })).status).toBe(204);
  expect((await conApodo())!.n).toBe(0);
});

it("la tarea programada borra las clasificaciones guardadas hace más de un día", async () => {
  const ahora = Date.now();
  await env.DB.prepare("INSERT INTO clasificaciones (clave, generada, datos) VALUES ('vieja', ?, '{}'), ('nueva', ?, '{}')")
    .bind(new Date(ahora - 25 * 3600_000).toISOString(), new Date(ahora - 3600_000).toISOString()).run();
  await tareaProgramada(env, ahora, async () => new Response(null, { status: 201 }));
  const { results } = await env.DB.prepare("SELECT clave FROM clasificaciones WHERE clave IN ('vieja', 'nueva')").all();
  expect(results).toEqual([{ clave: "nueva" }]);
});

it("si no se puede guardar la clasificación (p. ej., demasiado grande para una fila), el ranking sale igual", async () => {
  const mes = periodoDe("mes", Date.now()).clave;
  const b = await jugador();
  await env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado) VALUES (?, ?, 45, 90, 40, ?)").bind(b.id, mes, hace(1)).run();
  const falla = new Proxy(env.DB, { get(db, k) {
    if (k === "prepare") return (sql: string) => (sql.includes("INSERT INTO clasificaciones")
      ? { bind: () => ({ run: async () => { throw new Error("D1_ERROR: string or blob too big"); } }) } : db.prepare(sql));
    const v = Reflect.get(db, k);
    return typeof v === "function" ? v.bind(db) : v;
  } });
  const r = await ranking(b.t, "aciertos", "actual", { DB: falla, SIN_CACHE_RANKINGS: undefined });
  expect(r.estado).toBe(200);
  expect(r.cuerpo!.filas.map((f) => f.apodo)).toEqual([b.apodo]);
});

it("el invitado no ve rankings; tipo o periodo raros dan 400, y el reto diario ya no tiene ranking (spec del 2026-10-29, §4.5)", async () => {
  const invitado = await token({ proveedor: "anonymous" });
  expect((await ranking(invitado, "puntuacion")).estado).toBe(403);
  const j = await jugador();
  expect((await ranking(j.t, "fondeo")).estado).toBe(400);
  expect((await ranking(j.t, "diario")).estado).toBe(400);
  expect((await pedir("GET", "/api/rankings/diario/yo", { token: j.t })).status).toBe(400);
  expect((await ranking(j.t, "aciertos", "siempre")).estado).toBe(400);
  expect((await ranking(j.t, "puntuacion", "siempre")).estado).toBe(400);
});

it("el perfil público trae el puesto y la cifra de los rankings donde sale, y ya no el del reto diario", async () => {
  const [a, b] = [await jugador(), await jugador()];
  await puntuar(a.id, 1700);
  await puntuar(b.id, 1800);
  await env.DB.prepare("INSERT INTO diario_semanas (usuario, semana, r_total, retos, alcanzado) VALUES (?, ?, 2.5, 1, ?)")
    .bind(a.id, periodoDe("semana", Date.now()).clave, hace(1)).run();   // una semana que quedó de antes
  const perfil = await (await pedir("GET", `/api/perfiles/${a.apodo}`, { token: b.t })).json<{ rankings: unknown[] }>();
  expect(perfil.rankings).toEqual([{ tipo: "puntuacion", puesto: 2, total: 2, cifra: 1700 }]);
});

it("tu fila sola (GET /rankings/:tipo/yo): la del competitivo sin leer la lista, y 400 con un tipo que no existe", async () => {
  const actual = periodoDe("temporada", Date.now()).clave;
  const a = await jugador();
  await env.DB.prepare(`INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, dias, estado, alcanzado, setups, caida, puntos)
                        VALUES (?, ?, ?, 'UTC', 10400000, 3, 'en_curso', ?, 20, 1, 3.5)`).bind(actual, a.id, crypto.randomUUID(), hace(1)).run();
  const r = await pedir("GET", "/api/rankings/torneo/yo", { token: a.t });
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ tipo: "torneo", periodo: actual, cierra: new Date(periodoDeClave("temporada", actual).fin).toISOString(),
    tu: { puesto: 1, total: 1, cifra: 3.5, motivo: null, pct: 4, caida: 1, dias: 3, setups: 20 } });
  const nadie = await jugador();
  expect(await (await pedir("GET", "/api/rankings/torneo/yo", { token: nadie.t })).json()).toMatchObject({ tu: { motivo: "sin_participar" } });
  expect((await pedir("GET", "/api/rankings/otro/yo", { token: a.t })).status).toBe(400);
});
