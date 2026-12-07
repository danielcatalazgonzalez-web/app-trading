import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { FilaSetup } from "../src/catalogo";
import { despuesDeDiario, prepararHasta } from "../src/diario";
import { marcarReservaDiario, sentenciasReservaDiario, sentenciasReservaSemanal } from "../src/reserva-diario";
import { fila, pedir, retirarCatalogo, sembrarFilas, sembrarMes, sembrarReserva, token } from "./ayudas";

const DIA_MS = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const T0 = Date.parse("2024-01-01T00:00:00Z");

/** `n` setups de un activo, uno por día (o en los días dados), con intradía y swing alternos. */
function serie(activo: string, base: number, n: number, o: { dias?: (i: number) => number; estilo?: (i: number) => string } = {}): FilaSetup[] {
  return Array.from({ length: n }, (_, i) => fila(base + i, {
    activo, estilo: o.estilo?.(i) ?? (i % 2 === 0 ? "intradia" : "swing"), momento: iso(T0 + (o.dias?.(i) ?? i) * DIA_MS), cierre: 60,
  }));
}

const aplicar = (porActivo?: number) => env.DB.batch(sentenciasReservaDiario(porActivo).map((s) => env.DB.prepare(s)));
const estados = async (activo: string) => Object.fromEntries((await env.DB.prepare(
  "SELECT estado, COUNT(*) AS n FROM reserva_diario WHERE activo = ? GROUP BY estado",
).bind(activo).all<{ estado: string; n: number }>()).results.map((r) => [r.estado, r.n]));

describe("la reserva del reto diario", () => {
  it("pasa a reserva 2 los 220 públicos más recientes de cada activo, con los dos estilos", async () => {
    const filas = serie("rd01", 10_000, 300);
    const certificado = fila(10_400, { activo: "rd01", reserva: 1, momento: iso(T0 + 400 * DIA_MS), cierre: 60 });
    await sembrarFilas([...filas, certificado]);
    await aplicar();
    const reserva = await env.DB.prepare("SELECT id FROM setups WHERE activo = 'rd01' AND reserva = 2 ORDER BY momento").all<{ id: string }>();
    expect(reserva.results.map((r) => r.id)).toEqual(filas.slice(80).map((f) => f.id));
    const enCola = await env.DB.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT s.estilo) AS estilos FROM reserva_diario r JOIN setups s ON s.id = r.setup WHERE r.activo = 'rd01'")
      .first();
    expect(enCola).toEqual({ n: 220, estilos: 2 });
    expect(await env.DB.prepare("SELECT reserva FROM setups WHERE id = ?").bind(certificado.id).first()).toEqual({ reserva: 1 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM setups WHERE activo = 'rd01' AND reserva = 0").first()).toEqual({ n: 80 });
  });

  it("es idempotente: repetirla deja lo mismo, y un «usado» no vuelve a «libre» ni pasa a «quemado»", async () => {
    await sembrarFilas(serie("rd02", 11_000, 260));
    await aplicar();
    const antes = await estados("rd02");
    const primero = await env.DB.prepare("SELECT setup FROM reserva_diario WHERE activo = 'rd02' ORDER BY momento LIMIT 1").first<{ setup: string }>();
    await env.DB.prepare("UPDATE reserva_diario SET estado = 'usado' WHERE setup = ?").bind(primero!.setup).run();
    await aplicar();
    await aplicar();
    expect(await env.DB.prepare("SELECT estado FROM reserva_diario WHERE setup = ?").bind(primero!.setup).first()).toEqual({ estado: "usado" });
    const despues = await estados("rd02");
    expect(Object.values(despues).reduce((a, b) => a + b, 0)).toBe(220);
    expect(despues.usado).toBe(1);
    expect((despues.libre ?? 0) + 1 + (despues.quemado ?? 0)).toBe((antes.libre ?? 0) + (antes.quemado ?? 0));
  });

  it("si una recarga devuelve el bloque a público, vuelve a marcarlo sin elegir otro", async () => {
    await sembrarFilas(serie("rd06", 16_000, 240));
    await aplicar();
    await env.DB.prepare("UPDATE setups SET reserva = 0 WHERE activo = 'rd06'").run();   // lo que hace el «upsert» de la carga
    await aplicar();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM setups WHERE activo = 'rd06' AND reserva = 2").first()).toEqual({ n: 220 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM reserva_diario WHERE activo = 'rd06'").first()).toEqual({ n: 220 });
  });

  it("quema los del bloque que caen dentro del margen del último público (16 días en swing)", async () => {
    // 5 públicos cada 30 días (el último, swing, el día 120); del bloque, los días 125, 128 y 131 caen en sus 16 días
    const dias = (i: number) => (i <= 4 ? i * 30 : i <= 7 ? 120 + 5 + (i - 5) * 3 : 140 + (i - 8) * 30);
    await sembrarFilas(serie("rd03", 12_000, 225, { dias, estilo: (i) => (i === 4 ? "swing" : "intradia") }));
    await aplicar();
    expect(await estados("rd03")).toEqual({ libre: 217, quemado: 3 });
    const quemados = await env.DB.prepare("SELECT setup FROM reserva_diario WHERE activo = 'rd03' AND estado = 'quemado' ORDER BY momento").all<{ setup: string }>();
    expect(quemados.results.map((r) => r.setup)).toEqual([5, 6, 7].map((i) => fila(12_000 + i).id));
  });

  it("un activo sin tiempos no entra", async () => {
    await sembrarFilas(Array.from({ length: 30 }, (_, i) => fila(13_000 + i, { activo: "rd04" })));
    await aplicar();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM reserva_diario WHERE activo = 'rd04'").first()).toEqual({ n: 0 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM setups WHERE activo = 'rd04' AND reserva = 0").first()).toEqual({ n: 30 });
  });

  it("la reserva 2 no sale en Entrenar, examen ni fondeo", async () => {
    await retirarCatalogo();   // el examen saca de todo el catálogo: así solo podría sacar estos
    await sembrarMes({ activo: "rd05", base: 14_000, n: 40, dificultad: "dificil" });
    await aplicar(40);   // todo el activo pasa al reto diario
    const t = await token();
    const entrenar = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 10, filtros: { activos: ["rd05"] } } });
    expect(entrenar.status).toBe(422);
    expect(await entrenar.json()).toMatchObject({ codigo: "sin_setups" });
    const examen = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen" } });
    expect(examen.status).toBe(422);
    expect(await examen.json()).toMatchObject({ codigo: "sin_setups", disponibles: 0 });
    const fondeo = await pedir("POST", "/api/fondeo", { token: t, cuerpo: { capital: 10_000, estilo: "intradia", activos: ["rd05"] } });
    expect(fondeo.status).toBe(422);
    expect(await fondeo.json()).toMatchObject({ codigo: "sin_meses" });
  });
});

describe("la reserva del torneo semanal (spec del hito 9, §7.4)", () => {
  const aplicarSemanal = (porActivo?: number) => env.DB.batch(sentenciasReservaSemanal(porActivo).map((s) => env.DB.prepare(s)));
  const momentos = async (activo: string, uso: string) => (await env.DB.prepare(
    "SELECT momento FROM reserva_diario WHERE activo = ? AND uso = ? ORDER BY momento",
  ).bind(activo, uso).all<{ momento: string }>()).results.map((r) => r.momento);

  it("el torneo se queda con los 60 libres más recientes de cada activo, todos posteriores a los del reto diario", async () => {
    await sembrarFilas(serie("rs01", 20_000, 300));
    await aplicar();
    await aplicarSemanal();
    const delTorneo = await momentos("rs01", "semanal");
    const delReto = await momentos("rs01", "diario");
    expect(delTorneo).toHaveLength(60);
    expect(delReto).toHaveLength(160);
    expect(delTorneo[0] > delReto.at(-1)!).toBe(true);
  });

  it("es idempotente: con el activo ya repartido no mueve nada más", async () => {
    await sembrarFilas(serie("rs02", 21_000, 300));
    await aplicar();
    await aplicarSemanal();
    await env.DB.prepare("UPDATE reserva_diario SET estado = 'usado' WHERE setup = (SELECT setup FROM reserva_diario WHERE activo = 'rs02' AND uso = 'semanal' ORDER BY momento LIMIT 1)").run();
    await aplicarSemanal();
    await aplicarSemanal();
    expect(await momentos("rs02", "semanal")).toHaveLength(60);
  });

  it("marcar la reserva reparte también la del torneo y la cuenta aparte", async () => {
    await sembrarFilas(serie("rs03", 22_000, 300));
    const filas = await marcarReservaDiario(env.DB);
    expect(filas.find((f) => f.activo === "rs03")).toMatchObject({ semanal: 60, libre: 160 - (filas.find((f) => f.activo === "rs03")!.quemado) });
  });

  it("el reto diario ya no saca setups del torneo", async () => {
    await env.DB.prepare("DELETE FROM reserva_diario").run();
    await sembrarReserva(8, 20, 23_000);
    await aplicarSemanal(19);   // al reto le queda uno por activo: el segundo día no le llega sin tocar los del torneo
    await prepararHasta(env.DB, env.SETUPS, "2024-01-08", "2024-01-01", Date.parse("2024-01-08T00:00:00Z"));
    const servidos = await env.DB.prepare(
      "SELECT COUNT(*) AS n, SUM(r.uso = 'semanal') AS delTorneo FROM retos_diarios_setups s JOIN reserva_diario r ON r.setup = s.setup",
    ).first<{ n: number; delTorneo: number }>();
    expect(servidos!.n).toBeGreaterThan(0);
    expect(servidos!.delTorneo).toBe(0);
  });

  it("el «después» del último del reto diario se recorta en el primero del torneo de su activo", async () => {
    await env.DB.prepare("DELETE FROM reserva_diario").run();
    await sembrarReserva(1, 10, 24_000);   // uno cada 12 h; el «después» dura 24 h
    await aplicarSemanal(4);
    const { results } = await env.DB.prepare("SELECT setup, momento, uso FROM reserva_diario ORDER BY momento").all<{ setup: string; momento: string; uso: string }>();
    const ultimoDelReto = results.filter((r) => r.uso === "diario").at(-1)!;
    const despues = await despuesDeDiario(env, ultimoDelReto.setup, "compra");
    const ultimaVela = Math.max(...Object.values(despues.velas).flatMap((v) => v!.map((x) => x[0])));
    expect(ultimaVela + 300).toBeLessThanOrEqual(12 * 3600);   // no pasa del momento del primero del torneo (12 h después)
  });
});

describe("lo que lee la reserva (revisión final del 3b: el plan gratuito lee 5 millones de filas al día)", () => {
  it("no recorre los públicos de su activo una vez por cada setup de la cola", async () => {
    await env.DB.prepare("DELETE FROM reserva_diario").run();
    await sembrarFilas([...serie("rl01", 30_000, 2_000), ...serie("rl02", 33_000, 2_000)]);
    const { medirFilas } = await import("./ayudas");
    const medida = medirFilas();
    await marcarReservaDiario(medida.db);
    // con la subconsulta por fila eran ~440 × 1.780 ≈ 800.000; leyendo cada tabla unas pocas veces, decenas de miles
    expect(medida.filas()).toBeLessThan(60_000);
  });
});
