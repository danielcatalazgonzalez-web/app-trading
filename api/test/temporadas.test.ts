import { insigniaDe, periodoAnterior, periodoDe, periodoDeClave, reiniciar } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { puntuarPendientes } from "../src/puntuacion";
import type { Ranking } from "../src/rankings";
import { cerrarTemporadaRango } from "../src/temporadas";
import { conApodo, fila, idPrueba, pedir, sembrarFilas, vaciarTablasRangos } from "./ayudas";

beforeEach(vaciarTablasRangos);

const T5 = "2026-T5";
const T6 = "2026-T6";
const EN_T6 = Date.parse("2026-11-01T00:15:00Z");
const DIA_MS = 86_400_000;
const hace = (dias: number) => new Date(Date.now() - dias * DIA_MS).toISOString();
const ACTUAL = periodoDe("temporada", Date.now()).clave;
const ANTERIOR = periodoAnterior("temporada", ACTUAL);

interface OpcionesFila { puntuacion: number; maxima?: number | null; margen?: number; partidas?: number; temporada?: string; ultima?: string }
async function puntuacion(usuario: string, o: OpcionesFila): Promise<void> {
  const ultima = o.ultima ?? "2026-10-20T10:00:00Z";
  await env.DB.prepare(`INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima)
                        VALUES (?, ?, ?, 0.06, ?, ?, ?, ?, ?)`)
    .bind(usuario, o.puntuacion, o.margen ?? 60, o.partidas ?? 40, ultima, ultima, o.temporada ?? T5, o.maxima === undefined ? o.puntuacion : o.maxima)
    .run();
}
async function guardada(usuario: string | null, temporada: string, final: number, maxima: number, alcanzado = "2026-10-01T00:00:00Z") {
  await env.DB.prepare(`INSERT INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado) VALUES (?, ?, ?, ?, 40, ?, ?)`)
    .bind(usuario, temporada, final, maxima, alcanzado, alcanzado).run();
}

it("al cambiar de temporada, la tarea guarda la puntuación final y la máxima y reinicia a mitad de camino", async () => {
  const { id } = await conApodo();
  await puntuacion(id, { puntuacion: 2200, maxima: 2250 });
  expect(await cerrarTemporadaRango(env.DB, EN_T6)).toBe(true);
  expect(await env.DB.prepare("SELECT temporada, puntuacion, maxima, partidas FROM temporadas_rango WHERE usuario = ?").bind(id).first())
    .toEqual({ temporada: T5, puntuacion: 2200, maxima: 2250, partidas: 40 });
  expect(await env.DB.prepare("SELECT puntuacion, margen, temporada, maxima, alcanzado FROM puntuaciones WHERE usuario = ?").bind(id).first())
    .toEqual({ puntuacion: reiniciar({ puntuacion: 2200, margen: 60, volatilidad: 0.06 }).puntuacion, margen: 200, temporada: T6, maxima: null,
               alcanzado: "2026-11-01T00:00:00.000Z" });
  // la segunda pasada no hace nada: ni guarda otra vez ni vuelve a reiniciar
  expect(await cerrarTemporadaRango(env.DB, EN_T6 + 60_000)).toBe(false);
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM temporadas_rango").first<{ n: number }>())!.n).toBe(1);
  expect((await env.DB.prepare("SELECT puntuacion FROM puntuaciones WHERE usuario = ?").bind(id).first<{ puntuacion: number }>())!.puntuacion).toBe(1850);
});

it("quien no terminó la calibración o no jugó en la temporada no guarda insignia, pero también se reinicia", async () => {
  const [calibrando, sinJugar] = [await conApodo(), await conApodo()];
  await puntuacion(calibrando.id, { puntuacion: 1600, partidas: 10, maxima: null });
  await puntuacion(sinJugar.id, { puntuacion: 1700, maxima: null });   // reiniciado al empezar T5 y sin jugar después
  await cerrarTemporadaRango(env.DB, EN_T6);
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM temporadas_rango").first<{ n: number }>())!.n).toBe(0);
  const { results } = await env.DB.prepare("SELECT usuario, puntuacion, temporada FROM puntuaciones ORDER BY puntuacion").all();
  expect(results).toEqual([{ usuario: calibrando.id, puntuacion: 1550, temporada: T6 }, { usuario: sinJugar.id, puntuacion: 1600, temporada: T6 }]);
});

it("si la tarea no ha pasado, puntuar en la temporada nueva guarda y reinicia antes de jugar", async () => {
  const { id } = await conApodo();
  await puntuacion(id, { puntuacion: 2200, maxima: 2250 });
  const f = fila(910_001, { dificultad: "dificil" });
  await sembrarFilas([f]);
  const sesion = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'examen', 2, '{}', ?, 30, 'terminada')")
      .bind(sesion, id, "2026-10-31T23:50:00Z"),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 2, 'compra', 1.5, -1, ?)")
      .bind(id, sesion, idPrueba(910_001), "2026-10-31T23:55:00Z"),
  ]);
  await puntuarPendientes(env.DB, { id, anonimo: false }, Date.parse("2026-11-01T00:05:00Z"));
  expect(await env.DB.prepare("SELECT temporada, puntuacion, maxima FROM temporadas_rango WHERE usuario = ?").bind(id).first())
    .toEqual({ temporada: T5, puntuacion: 2200, maxima: 2250 });
  const tras = (await env.DB.prepare("SELECT puntuacion, temporada, maxima FROM puntuaciones WHERE usuario = ?").bind(id)
    .first<{ puntuacion: number; temporada: string; maxima: number }>())!;
  expect(tras.temporada).toBe(T6);
  expect(Math.abs(tras.puntuacion - 1850)).toBeLessThan(60);
  expect(tras.maxima).toBe(tras.puntuacion);   // la primera partida de T6 ya cuenta para su insignia
});

it("el ranking de Puntuación es de la temporada: la actual en vivo y la anterior tal como acabó, con su Leyenda", async () => {
  const [a, b, c] = [await conApodo(), await conApodo(), await conApodo()];
  await puntuacion(a.id, { puntuacion: 1900, temporada: ACTUAL, ultima: hace(1) });
  await puntuacion(b.id, { puntuacion: 1700, temporada: ACTUAL, ultima: hace(1) });
  await puntuacion(c.id, { puntuacion: 2300, temporada: ANTERIOR, ultima: hace(40) });   // aún sin reiniciar: no sale en la actual
  await guardada(c.id, ANTERIOR, 2300, 2350);
  await guardada(a.id, ANTERIOR, 1600, 1700);
  const actual = await (await pedir("GET", "/api/rankings/puntuacion", { token: a.t })).json<Ranking>();
  expect(actual.periodo).toBe(ACTUAL);
  expect(actual.filas.map((f) => f.apodo)).toEqual([a.apodo, b.apodo]);
  const anterior = await (await pedir("GET", "/api/rankings/puntuacion?periodo=anterior", { token: a.t })).json<Ranking>();
  expect(anterior.periodo).toBe(ANTERIOR);
  expect(anterior.cierra).toBe(new Date(periodoDeClave("temporada", ANTERIOR).fin).toISOString());
  expect(anterior.filas.map((f) => [f.apodo, f.cifra, f.leyenda ?? false])).toEqual([[c.apodo, 2300, true], [a.apodo, 1600, false]]);
  expect(anterior.tu).toMatchObject({ puesto: 2, cifra: 1600, motivo: null });
  expect((await (await pedir("GET", "/api/rankings/puntuacion?periodo=anterior", { token: b.t })).json<Ranking>()).tu)
    .toMatchObject({ puesto: null, motivo: "sin_participar" });
});

it("GET /api/yo/rango trae la temporada, el mejor rango de la temporada y las insignias, Leyenda incluida", async () => {
  const a = await conApodo();
  const antesDeAyer = periodoAnterior("temporada", ANTERIOR);
  await puntuacion(a.id, { puntuacion: 1800, maxima: 1850, temporada: ACTUAL, ultima: hace(1) });
  await guardada(a.id, ANTERIOR, 2300, 2350);
  await guardada(a.id, antesDeAyer, 1700, 1700);
  const inicio = periodoDeClave("temporada", ACTUAL).inicio;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (?, ?, 2300)").bind(a.id, new Date(inicio - DIA_MS).toISOString().slice(0, 10)),
    env.DB.prepare("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (?, ?, 1800)").bind(a.id, new Date(inicio).toISOString().slice(0, 10)),
  ]);
  const r = await (await pedir("GET", "/api/yo/rango", { token: a.t })).json<Record<string, unknown>>();
  expect(r.temporada).toEqual({ clave: ACTUAL, cierra: new Date(periodoDeClave("temporada", ACTUAL).fin).toISOString() });
  expect(r.mejor).toEqual(insigniaDe(1850));
  expect(r.insignias).toEqual([
    { temporada: ANTERIOR, ...insigniaDe(2350), leyenda: true },
    { temporada: antesDeAyer, ...insigniaDe(1700), leyenda: false },
  ]);
  expect(r.grafica).toEqual([{ fecha: new Date(inicio).toISOString().slice(0, 10), puntuacion: 1800 }]);
});

it("al leer «Tu rango» antes de que pase la tarea, la temporada nueva ya sale reiniciada, con la insignia de la anterior (revisión final)", async () => {
  const a = await conApodo();
  await puntuacion(a.id, { puntuacion: 2200, maxima: 2250, temporada: ANTERIOR, ultima: hace(2) });
  const r = await (await pedir("GET", "/api/yo/rango", { token: a.t })).json<Record<string, unknown>>();
  expect(r.puntuacion).toBe(Math.round(reiniciar({ puntuacion: 2200, margen: 60, volatilidad: 0.06 }).puntuacion));
  expect(r.insignias).toEqual([{ temporada: ANTERIOR, ...insigniaDe(2250), leyenda: expect.any(Boolean) }]);
  expect(await env.DB.prepare("SELECT temporada FROM puntuaciones WHERE usuario = ?").bind(a.id).first()).toEqual({ temporada: ACTUAL });
});

it("borrar la cuenta deja sus temporadas como «Cuenta borrada»", async () => {
  const [a, b] = [await conApodo(), await conApodo()];
  await guardada(a.id, ANTERIOR, 1900, 1950);
  await guardada(b.id, ANTERIOR, 1700, 1750);
  expect((await pedir("DELETE", "/api/cuenta", { token: a.t })).status).toBe(204);
  const anterior = await (await pedir("GET", "/api/rankings/puntuacion?periodo=anterior", { token: b.t })).json<Ranking>();
  expect(anterior.filas.map((f) => [f.apodo, f.cifra])).toEqual([[null, 1900], [b.apodo, 1700]]);
});
