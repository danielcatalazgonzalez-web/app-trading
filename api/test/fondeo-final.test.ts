import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { decodificarSub, pedir, sembrarMes, token } from "./ayudas";

type Reto = { id: string; setupActual: string };

async function empezar(activo: string, base: number, o: Partial<Parameters<typeof sembrarMes>[0]> = {}) {
  const filas = await sembrarMes({ activo, base, n: 20, ...o });
  const t = await token();
  const r = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: [activo] } });
  if (r.status !== 201) throw new Error(`no se pudo crear el reto: ${r.status}`);
  return { t, reto: await r.json<Reto>(), filas };
}

const decidir = (t: string, sesion: string, setup: string, riesgo?: number) =>
  pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion, setup, decision: riesgo === undefined ? "no_entraria" : "entraria",
    ...(riesgo === undefined ? {} : { riesgo }) } });
const abandonar = (t: string, id: string) => pedir("POST", `/api/fondeo/${id}/abandonar`, { token: t });

it("el final: el mes revelado, la curva y la revisión con riesgo y $", async () => {
  const { t, reto, filas } = await empezar("fin01", 760_000, { desde: "2024-03-14T00:00:00Z", r: (i) => (i === 2 ? -1 : 1) });
  for (const [i, riesgo] of [1, undefined, 2, 0.5].entries()) expect((await decidir(t, reto.id, filas[i].id, riesgo)).status).toBe(201);
  await abandonar(t, reto.id);
  const r = await pedir("GET", `/api/fondeo/${reto.id}`, { token: t });
  expect(r.status).toBe(200);
  const final = await r.json<{ curva: number[]; saldo: number; revision: { setups: { setup: string; decision: string; riesgo: number | null; cambio: number }[]; completa: boolean } }>();
  expect(final).toMatchObject({ id: reto.id, capital: 1_000_000, estilo: "intradia", activos: ["fin01"], desde: "2024-03-14", hasta: "2024-04-12",
    motivo: "abandonado", pct: -0.53, saldo: 994_749, curva: [1_010_000, 1_010_000, 989_800, 994_749] });
  expect(final.revision.setups.map((s) => [s.setup, s.decision, s.riesgo, s.cambio])).toEqual([
    [filas[0].id, "entraria", 1, 10_000], [filas[1].id, "no_entraria", null, 0], [filas[2].id, "entraria", 2, -20_200], [filas[3].id, "entraria", 0.5, 4_949],
  ]);
  expect(final.revision.completa).toBe(false);
});

it("404 mientras está abierto y para otro usuario", async () => {
  const { t, reto } = await empezar("fin02", 761_000);
  expect((await pedir("GET", `/api/fondeo/${reto.id}`, { token: t })).status).toBe(404);
  await abandonar(t, reto.id);
  expect((await pedir("GET", `/api/fondeo/${reto.id}`, { token: t })).status).toBe(200);
  expect((await pedir("GET", `/api/fondeo/${reto.id}`, { token: await token() })).status).toBe(404);
  expect((await pedir("GET", "/api/fondeo/no-es-un-id", { token: t })).status).toBe(404);
});

it("historial de 20 en 20, el más reciente primero, con estado, motivo y %", async () => {
  const t = await token();
  const sub = decodificarSub(t);
  const creadas = Array.from({ length: 21 }, (_, i) => new Date(Date.UTC(2024, 0, 1, i)).toISOString());
  await env.DB.batch(creadas.flatMap((creada) => {
    const id = crypto.randomUUID();
    return [
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'fondeo', 1, '{}', ?, 20, 'terminada')")
        .bind(id, sub, creada),
      env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima, motivo, pct, terminada)
        VALUES (?, ?, 2500000, 'swing', '["xauusd","eurusd"]', 2250000, 2300000, '2023-03-14T00:00:00Z', '2023-04-13T00:00:00Z', ?, 'limite_total', -10, ?)`)
        .bind(id, sub, creada, creada),
    ];
  }));
  const pagina = await (await pedir("GET", "/api/fondeo", { token: t })).json<{ creada: string }[]>();
  expect(pagina).toHaveLength(20);
  expect(pagina[0]).toMatchObject({ creada: creadas[20], capital: 2_500_000, estilo: "swing", activos: ["xauusd", "eurusd"],
    estado: "terminada", motivo: "limite_total", pct: -10 });
  const resto = await (await pedir("GET", `/api/fondeo?antes=${encodeURIComponent(pagina[19].creada)}`, { token: t })).json<{ creada: string }[]>();
  expect(resto.map((f) => f.creada)).toEqual([creadas[0]]);
  expect((await pedir("GET", "/api/fondeo", { token: await token({ proveedor: "anonymous" }) })).status).toBe(403);
});

it("Progreso: las decisiones del reto cuentan al cerrarse, y sube la versión (Review Focus 2)", async () => {
  const { t, reto, filas } = await empezar("fin03", 762_000);
  await decidir(t, reto.id, filas[0].id, 1);
  await decidir(t, reto.id, filas[1].id);
  const delReto = new Set(filas.map((f) => f.id));
  const antes = await (await pedir("GET", "/api/progreso/decisiones", { token: t })).json<{ decisiones: { setup: string }[]; version: number }>();
  expect(antes.decisiones.filter((d) => delReto.has(d.setup))).toEqual([]);
  await abandonar(t, reto.id);
  const despues = await (await pedir("GET", "/api/progreso/decisiones", { token: t }))
    .json<{ decisiones: { setup: string; nivel: number; decision: string }[]; version: number }>();
  expect(despues.decisiones.filter((d) => delReto.has(d.setup)).map((d) => [d.nivel, d.decision])).toEqual([[1, "entraria"], [1, "no_entraria"]]);
  expect(despues.version).toBe(antes.version + 1);
});

it("el mes revelado incluye su último día aunque la ventana no empiece a medianoche (revisión final, importante 3)", async () => {
  const { t, reto } = await empezar("fin04", 763_000, { desde: "2024-03-14T15:27:00Z" });
  await abandonar(t, reto.id);
  expect(await (await pedir("GET", `/api/fondeo/${reto.id}`, { token: t })).json()).toMatchObject({ desde: "2024-03-14", hasta: "2024-04-13" });
});
