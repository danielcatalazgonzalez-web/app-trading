import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { gz, pedir, sembrarFilas, token } from "../test/ayudas";

const { filas, antes, despues } = env.MUESTRA_REAL;
const TEMPORALIDADES = ["D1", "H1", "H4", "M1", "M15", "M30", "M5"];

beforeAll(async () => {
  await sembrarFilas(filas);
  for (const f of filas) {
    await env.SETUPS.put(`antes/${f.id}.json.gz`, await gz(antes[f.id]));
    await env.SETUPS.put(`despues/${f.id}.json.gz`, await gz(despues[f.id]));
  }
});

it("hay una muestra real de al menos 10 setups", () => {
  expect(filas.length).toBeGreaterThanOrEqual(10);
});

it("recorrido completo de nivel 1 con setups reales", async () => {
  const t = await token();
  const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: filas.length } });
  expect(r.status).toBe(201);
  const sesion = await r.json() as { id: string; setups: string[] };
  expect(new Set(sesion.setups)).toEqual(new Set(filas.map((f) => f.id)));

  for (const id of sesion.setups) {
    const ra = await pedir("GET", `/api/sesiones/${sesion.id}/setups/${id}/antes`, { token: t });
    expect(ra.status).toBe(200);
    const doc = await ra.json() as { estilo: string; velas: Record<string, number[][]> };
    expect(Object.keys(doc.velas).sort()).toEqual(TEMPORALIDADES);
    const entrada = doc.estilo === "intradia" ? "M5" : "H1";
    expect(doc.velas[entrada].at(-1)![4]).toBeCloseTo(0, 6);      // precios relativos: la vela de señal cierra en 0
    expect(JSON.stringify(doc)).not.toMatch(/\d{4}-\d{2}-\d{2}/);  // sin fechas reales
    expect(doc).not.toHaveProperty("compra");

    const rr = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: sesion.id, setup: id, decision: "entraria" } });
    expect(rr.status).toBe(201);
    const resultado = await rr.json() as { compra: { r: number }; venta: { r: number } };
    expect(resultado.compra.r).toBe(despues[id].compra.r);
    expect(resultado.venta.r).toBe(despues[id].venta.r);
  }
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(sesion.id).all<{ n: number }>();
  expect(results[0].n).toBe(filas.length);
});

it("en el nivel 2 los setups reales llegan sin dirección", async () => {
  const t = await token();
  const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 2, tamano: 3 } });
  const sesion = await r.json() as { id: string; setups: string[] };
  for (const id of sesion.setups) {
    const doc = await (await pedir("GET", `/api/sesiones/${sesion.id}/setups/${id}/antes`, { token: t })).json();
    expect(doc).not.toHaveProperty("direccion");
  }
});
