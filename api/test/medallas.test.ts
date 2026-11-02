import { DIAS_MINIMOS_TORNEO, SETUPS_MINIMOS_TORNEO, insigniaDe, periodoAnterior, periodoDe } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { medallasCompetitivo } from "../src/medallas";
import { conApodo, pedir, token, vaciarTablasRangos } from "./ayudas";

beforeEach(vaciarTablasRangos);

const AHORA = Date.now();
const ACTUAL = periodoDe("temporada", AHORA).clave;
const ANTERIOR = periodoAnterior("temporada", ACTUAL);
const MES = periodoDe("mes", AHORA).clave;

/** Una cuenta del Competitivo de la temporada anterior. */
async function cuenta(usuario: string, o: { puntos: number; dias?: number; setups?: number; estado?: string; alcanzado?: string }) {
  await env.DB.prepare(`INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, dias, estado, alcanzado, setups, maximo, caida, puntos)
                        VALUES (?, ?, NULL, 'Europe/Madrid', 10000000, ?, ?, ?, ?, 10000000, 0, ?)`)
    .bind(ANTERIOR, usuario, o.dias ?? DIAS_MINIMOS_TORNEO, o.estado ?? "terminada", o.alcanzado ?? "2026-09-01T00:00:00Z",
          o.setups ?? SETUPS_MINIMOS_TORNEO, o.puntos).run();
}

it("medallas del Competitivo: los 3 primeros clasificados con puntos positivos, solo cuando ya no queda ninguna cuenta abierta, y una sola vez", async () => {
  const [a, b, c, d, e, f] = [await conApodo(), await conApodo(), await conApodo(), await conApodo(), await conApodo(), await conApodo()];
  await cuenta(a.id, { puntos: 12 });
  await cuenta(b.id, { puntos: 8 });
  await cuenta(c.id, { puntos: -1 });                                   // clasificado, pero sin puntos positivos
  await cuenta(d.id, { puntos: 15, dias: DIAS_MINIMOS_TORNEO - 1 });   // el mejor, pero no clasificó
  await cuenta(e.id, { puntos: 5, estado: "en_curso" });
  await cuenta(f.id, { puntos: 20, estado: "perdida" });
  expect(await medallasCompetitivo(env.DB, AHORA)).toBe(false);   // aún queda una abierta
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM medallas").first<{ n: number }>())!.n).toBe(0);
  await env.DB.prepare("UPDATE torneos_fondeo SET estado = 'terminada' WHERE usuario = ?").bind(e.id).run();
  expect(await medallasCompetitivo(env.DB, AHORA)).toBe(true);
  const { results } = await env.DB.prepare("SELECT usuario, tipo, periodo, puesto, cifra, participantes FROM medallas ORDER BY puesto").all();
  expect(results).toEqual([
    { usuario: a.id, tipo: "competitivo", periodo: ANTERIOR, puesto: 1, cifra: 12, participantes: 4 },
    { usuario: b.id, tipo: "competitivo", periodo: ANTERIOR, puesto: 2, cifra: 8, participantes: 4 },
    { usuario: e.id, tipo: "competitivo", periodo: ANTERIOR, puesto: 3, cifra: 5, participantes: 4 },
  ]);
  expect(await medallasCompetitivo(env.DB, AHORA)).toBe(false);
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM medallas").first<{ n: number }>())!.n).toBe(3);
});

it("el perfil, privado o público, trae medallas e insignias; el % del mes, solo con 90 decisiones", async () => {
  const p = await conApodo({ apodo: "Pepe_Trader" });
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada) VALUES (?, 'semanal', '2026-10-26', 1, 3.6, 37, ?)`)
      .bind(p.id, "2026-11-02T00:00:00Z"),
    env.DB.prepare(`INSERT INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada) VALUES (?, 'competitivo', ?, 2, 8, 41, ?)`)
      .bind(p.id, ANTERIOR, "2026-11-01T00:00:00Z"),
    env.DB.prepare(`INSERT INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado) VALUES (?, ?, 1900, 1950, 40, ?, ?)`)
      .bind(p.id, ANTERIOR, "2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z"),
    env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado) VALUES (?, ?, 6, 12, 50, ?)").bind(p.id, MES, "2026-11-01T00:00:00Z"),
  ]);
  const lector = await token();
  const privado = await (await pedir("GET", "/api/perfiles/Pepe_Trader", { token: lector })).json<Record<string, unknown>>();
  expect(privado.medallas).toEqual([
    { tipo: "semanal", periodo: "2026-10-26", puesto: 1, cifra: 3.6, participantes: 37 },
    { tipo: "competitivo", periodo: ANTERIOR, puesto: 2, cifra: 8, participantes: 41 },
  ]);
  expect(privado.insignias).toEqual([{ temporada: ANTERIOR, ...insigniaDe(1950), leyenda: true }]);
  expect(privado.publico).toBeUndefined();
  await env.DB.prepare("UPDATE usuarios SET publica = 1 WHERE id = ?").bind(p.id).run();
  const publico = await (await pedir("GET", "/api/perfiles/Pepe_Trader", { token: lector })).json<{ publico: { aciertosMes: unknown } }>();
  expect(publico.publico.aciertosMes).toEqual({ pct: null, decisiones: 12 });   // con 12 decisiones, sin %
  await env.DB.prepare("UPDATE aciertos_mes SET buenas = 39, decisiones = 95, pct = 41.05 WHERE usuario = ?").bind(p.id).run();
  expect((await (await pedir("GET", "/api/perfiles/Pepe_Trader", { token: lector })).json<{ publico: { aciertosMes: unknown } }>()).publico.aciertosMes)
    .toEqual({ pct: 41.05, decisiones: 95 });
});

it("«Tu rango» trae también tus medallas, de la más reciente a la más antigua", async () => {
  const p = await conApodo();
  await env.DB.batch(["2026-10-26", "2026-10-19"].map((semana, i) => env.DB.prepare(
    `INSERT INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada) VALUES (?, 'semanal', ?, ?, 2, 10, ?)`,
  ).bind(p.id, semana, i + 1, `2026-10-2${7 - i * 7}T00:00:00Z`)));
  const r = await (await pedir("GET", "/api/yo/rango", { token: p.t })).json<{ medallas: { periodo: string }[] }>();
  expect(r.medallas.map((m) => m.periodo)).toEqual(["2026-10-26", "2026-10-19"]);
});
