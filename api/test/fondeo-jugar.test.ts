import { type SetupDespues, pctFinal } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import type { FilaSetup } from "../src/catalogo";
import { cerrarReto, filaDeReto } from "../src/fondeo";
import { despuesDe, fila, nuevaSesion, pedir, sembrarCompletos, sembrarMes, token } from "./ayudas";

type Reto = { id: string; total: number; setupActual: string | null; saldo: number; respondidos: number };
type Cuerpo = { despues: Record<string, unknown> & { velas: { M5?: number[][] } }; r: number; cambio: number; reto: Reto;
  final?: { motivo: string; pct: number }; codigo?: string };

const DIA_MS = 86_400_000;

async function empezar(activo: string, base: number, o: Partial<Parameters<typeof sembrarMes>[0]> = {}) {
  const filas = await sembrarMes({ activo, base, n: 30, ...o });
  const t = await token();
  const r = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: o.estilo ?? "intradia", activos: [activo] } });
  if (r.status !== 201) throw new Error(`no se pudo crear el reto: ${r.status}`);
  return { t, reto: await r.json<Reto>(), filas };
}

const decidir = (t: string, sesion: string, setup: string, riesgo?: number) =>
  pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion, setup, decision: riesgo === undefined ? "no_entraria" : "entraria",
    ...(riesgo === undefined ? {} : { riesgo }) } });

/** Juega `veces` setups seguidos (el que toca cada vez) y devuelve el cuerpo de la última respuesta. */
async function jugar(t: string, reto: Reto, veces: number, riesgo?: (i: number) => number | undefined): Promise<Cuerpo> {
  let setup = reto.setupActual!;
  let cuerpo: Cuerpo | null = null;
  for (let i = 0; i < veces; i++) {
    const r = await decidir(t, reto.id, setup, riesgo?.(i));
    expect(r.status).toBe(201);
    cuerpo = await r.json<Cuerpo>();
    setup = cuerpo.reto.setupActual!;
  }
  return cuerpo!;
}

const despues24h = (f: FilaSetup): SetupDespues =>
  ({ ...despuesDe(f, 1, -1), velas: { M5: Array.from({ length: 289 }, (_, i) => [i * 300, 0, 1, -1, 0, 1]) } });
const actual = async (t: string) => (await pedir("GET", "/api/fondeo/actual", { token: t }));

it("solo el «antes» del que toca; el «después» llega recortado, sin el lado contrario y sin fechas", async () => {
  const { t, reto, filas } = await empezar("jug01", 740_000, { despues: despues24h });   // un setup cada 12 h
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[1].id}/antes`, { token: t })).status).toBe(404);
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[0].id}/antes`, { token: t })).status).toBe(200);
  const r = await decidir(t, reto.id, filas[0].id, 1);
  expect(r.status).toBe(201);
  const texto = await r.text();
  expect(texto).not.toMatch(/momento|cierre|"20\d\d-/);
  const cuerpo = JSON.parse(texto) as Cuerpo;
  expect(Object.keys(cuerpo.despues).sort()).toEqual(["direccion", "id", "resultado", "v", "velas"]);
  expect(Math.max(...cuerpo.despues.velas.M5!.map((v) => v[0] + 300))).toBeLessThanOrEqual(43_200);
  expect(cuerpo).toMatchObject({ r: 1, cambio: 10_000, reto: { saldo: 1_010_000, respondidos: 1, setupActual: filas[1].id } });
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[0].id}/antes`, { token: t })).status).toBe(200);   // ya respondido
});

it("riesgo obligatorio al entrar, prohibido al no entrar y del 0,1 % al 10 % en pasos de 0,05 %", async () => {
  const { t, reto, filas } = await empezar("jug02", 741_000);
  const setup = filas[0].id;
  for (const cuerpo of [
    { sesion: reto.id, setup, decision: "entraria" },
    { sesion: reto.id, setup, decision: "no_entraria", riesgo: 1 },
    { sesion: reto.id, setup, decision: "entraria", riesgo: 0.33 },
    { sesion: reto.id, setup, decision: "entraria", riesgo: 0.05 },
    { sesion: reto.id, setup, decision: "entraria", riesgo: 10.5 },
    { sesion: reto.id, setup, decision: "entraria", riesgo: "1" },
    { sesion: reto.id, setup, decision: "dudo" },
  ]) expect((await pedir("POST", "/api/respuestas", { token: t, cuerpo })).status).toBe(400);
  expect(await (await actual(t)).json()).toMatchObject({ respondidos: 0 });
  await sembrarCompletos([fila(741_500, { activo: "jug02e" })]);
  const s = await nuevaSesion(t, { tamano: 1, filtros: { activos: ["jug02e"] } });
  const enEntrenar = await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: s.setups[0], decision: "entraria", riesgo: 1 } });
  expect(enEntrenar.status).toBe(400);
});

it("un riesgo libre mueve el saldo con ese %, y se guarda redondeado a centésimas", async () => {
  const { t, reto, filas } = await empezar("jug02b", 741_200);
  const primera = await decidir(t, reto.id, filas[0].id, 3.5);
  expect(primera.status).toBe(201);
  expect(await primera.json()).toMatchObject({ r: 1, cambio: 35_000, riesgo: 3.5, reto: { saldo: 1_035_000 } });
  const segunda = await decidir(t, reto.id, filas[1].id, 0.1 + 0.05);   // 0,15000000000000002
  expect(segunda.status).toBe(201);
  expect(await segunda.json()).toMatchObject({ riesgo: 0.15 });
});

it("fuera de turno: 409 y nada cambia", async () => {
  const { t, reto, filas } = await empezar("jug03", 742_000);
  const r = await decidir(t, reto.id, filas[2].id, 1);
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "fuera_de_turno" });
  expect(await (await actual(t)).json()).toMatchObject({ respondidos: 0, saldo: 1_000_000 });
});

it("la misma respuesta repetida devuelve lo mismo sin volver a cobrar", async () => {
  const { t, reto, filas } = await empezar("jug04", 743_000);
  const primera = await (await decidir(t, reto.id, filas[0].id, 2)).json<Cuerpo>();
  await decidir(t, reto.id, filas[1].id, 1);
  const repetida = await decidir(t, reto.id, filas[0].id, 2);
  expect(repetida.status).toBe(409);
  const cuerpo = await repetida.json<Cuerpo>();
  expect(cuerpo.codigo).toBe("respondido");
  expect([cuerpo.despues, cuerpo.r, cuerpo.cambio]).toEqual([primera.despues, primera.r, primera.cambio]);
  expect(await (await actual(t)).json()).toMatchObject({ respondidos: 2, saldo: 1_000_000 + 20_000 + 10_200 });
});

it("si la respuesta se perdió y se pulsa otra cosa, el 409 dice la decisión y el riesgo guardados", async () => {
  const { t, reto, filas } = await empezar("jug16", 755_000);
  expect(await (await decidir(t, reto.id, filas[0].id, 2)).json()).toMatchObject({ riesgo: 2 });
  const otra = await decidir(t, reto.id, filas[0].id);   // «No entraría» sobre el mismo setup
  expect(otra.status).toBe(409);
  expect(await otra.json()).toMatchObject({ codigo: "respondido", riesgo: 2 });
  expect(await (await decidir(t, reto.id, filas[1].id)).json()).toMatchObject({ riesgo: null });
});

it("de dos dispositivos a la vez, solo cuenta una", async () => {
  const { t, reto, filas } = await empezar("jug05", 744_000);
  const respuestas = await Promise.all([decidir(t, reto.id, filas[0].id, 1), decidir(t, reto.id, filas[0].id, 2)]);
  expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
  const [a, b] = await Promise.all(respuestas.map((r) => r.json<Cuerpo>()));
  expect(a.cambio).toBe(b.cambio);
  expect(await (await actual(t)).json()).toMatchObject({ respondidos: 1, saldo: 1_000_000 + a.cambio });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(reto.id).first()).toEqual({ n: 1 });
});

it("superado al llegar al +10 %", async () => {
  const { t, reto, filas } = await empezar("jug06", 745_000, { n: 20 });
  const ultima = await jugar(t, reto, 5, () => 2);
  expect(ultima.final).toEqual({ motivo: "superado", pct: 10.41 });
  expect(ultima.reto).toMatchObject({ saldo: 1_104_081, setupActual: null });
  expect((await actual(t)).status).toBe(204);
  const tarde = await decidir(t, reto.id, filas[5].id, 1);
  expect(tarde.status).toBe(409);
  expect(await tarde.json()).toMatchObject({ codigo: "reto_cerrado" });
});

it("límite diario", async () => {
  const { t, reto } = await empezar("jug07", 746_000, { n: 48, cadaMin: 120, r: () => -1 });   // 5 por día tras el tope
  const ultima = await jugar(t, reto, 3, () => 2);
  expect(ultima.final).toMatchObject({ motivo: "limite_diario" });
  expect(ultima.reto.saldo).toBe(941_192);
});

it("límite total", async () => {
  const { t, reto } = await empezar("jug08", 747_000, { n: 20, r: () => -1 });
  const quinta = await jugar(t, reto, 5, () => 2);
  expect(quinta.final).toBeUndefined();
  const sexta = await jugar(t, quinta.reto, 1, () => 2);
  expect(sexta.final).toMatchObject({ motivo: "limite_total" });
  expect(sexta.reto.saldo).toBe(885_843);
});

it("el último setup alcanza el objetivo: superado, no fin_mes (Review Focus 4)", async () => {
  const { t, reto } = await empezar("jug09", 748_000, { n: 20, r: (i) => (i === 19 ? 5 : 0) });
  const ultima = await jugar(t, reto, 20, (i) => (i === 19 ? 2 : undefined));
  expect(ultima.final).toEqual({ motivo: "superado", pct: 10 });
});

it("se acaba el mes", async () => {
  const { t, reto } = await empezar("jug10", 749_000, { n: 20 });
  const ultima = await jugar(t, reto, 20);
  expect(ultima.final).toEqual({ motivo: "fin_mes", pct: 0 });
});

it("abandonar: no superado con el % que llevaba, idempotente, y después nada más", async () => {
  const { t, reto, filas } = await empezar("jug11", 750_000, { n: 20 });
  await jugar(t, reto, 1, () => 1);
  for (let vez = 0; vez < 2; vez++) {
    const r = await pedir("POST", `/api/fondeo/${reto.id}/abandonar`, { token: t });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ final: { motivo: "abandonado", pct: 1 } });
  }
  expect(await (await decidir(t, reto.id, filas[1].id, 1)).json()).toMatchObject({ codigo: "reto_cerrado" });
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[1].id}/antes`, { token: t })).status).toBe(404);
  const otro = await token();
  expect((await pedir("POST", `/api/fondeo/${reto.id}/abandonar`, { token: otro })).status).toBe(404);
});

it("un abandono que leyó el reto antes de que se colara una decisión no pisa su saldo", async () => {
  const { t, reto } = await empezar("jug14", 753_000, { n: 20 });
  const vieja = (await filaDeReto(env.DB, reto.id))!;   // el abandono lee el reto...
  await jugar(t, reto, 1, () => 1);                       // ...y entra una decisión que cambia el saldo
  const tras = (await filaDeReto(env.DB, reto.id))!;
  expect(tras.saldo).not.toBe(vieja.saldo);
  expect(await cerrarReto(env.DB, vieja, "abandonado", vieja.saldo, new Date().toISOString())).toBe(false);
  expect(await filaDeReto(env.DB, reto.id)).toMatchObject({ motivo: null, saldo: tras.saldo });
  expect(await env.DB.prepare("SELECT estado FROM sesiones WHERE id = ?").bind(reto.id).first()).toEqual({ estado: "en_curso" });
  const r = await pedir("POST", `/api/fondeo/${reto.id}/abandonar`, { token: t });
  expect(await r.json()).toEqual({ final: { motivo: "abandonado", pct: pctFinal(tras.saldo, tras.capital) } });
  expect(await filaDeReto(env.DB, reto.id)).toMatchObject({ motivo: "abandonado", saldo: tras.saldo });
});

it("abandonar un reto que ya caducó lo cierra con la fecha de la caducidad, no con la de hoy", async () => {
  const { t, reto } = await empezar("jug15", 754_000, { n: 20 });
  const ultima = new Date(Date.now() - 40 * DIA_MS).toISOString();
  await env.DB.prepare("UPDATE retos_fondeo SET ultima = ? WHERE sesion = ?").bind(ultima, reto.id).run();
  expect((await pedir("POST", `/api/fondeo/${reto.id}/abandonar`, { token: t })).status).toBe(200);
  const caducidad = new Date(Date.parse(ultima) + 30 * DIA_MS).toISOString();
  expect(await filaDeReto(env.DB, reto.id)).toMatchObject({ motivo: "abandonado", terminada: caducidad });
});

it("una pestaña abierta más de 30 días: la jugada no cuenta (Review Focus 1)", async () => {
  const { t, reto, filas } = await empezar("jug12", 751_000);
  await env.DB.prepare("UPDATE retos_fondeo SET ultima = ? WHERE sesion = ?").bind(new Date(Date.now() - 31 * DIA_MS).toISOString(), reto.id).run();
  const r = await decidir(t, reto.id, filas[0].id, 1);
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ codigo: "reto_cerrado" });
  expect(await env.DB.prepare("SELECT motivo, respondidos FROM retos_fondeo WHERE sesion = ?").bind(reto.id).first())
    .toEqual({ motivo: "abandonado", respondidos: 0 });
});

it("el repaso de un setup respondido llega recortado y sin el lado contrario (Review Focus 2)", async () => {
  const { t, reto, filas } = await empezar("jug13", 752_000, { despues: despues24h });
  await decidir(t, reto.id, filas[0].id);
  const r = await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[0].id}/resultado`, { token: t });
  expect(r.status).toBe(200);
  const cuerpo = await r.json<Cuerpo["despues"]>();
  expect(Object.keys(cuerpo).sort()).toEqual(["direccion", "id", "puntos", "resultado", "v", "velas"]);   // y sus puntos (hito 8)
  expect(Math.max(...cuerpo.velas.M5!.map((v) => v[0] + 300))).toBeLessThanOrEqual(43_200);
});
