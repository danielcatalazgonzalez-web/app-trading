import { describe, expect, it } from "vitest";
import { type Cliente, ErrorApi, crearCliente } from "./cliente";

type Paso = Response | Error | "colgado";
const respuesta = (estado: number, cuerpo?: unknown, cabeceras: Record<string, string> = {}) =>
  new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", ...cabeceras } });

function preparar(pasos: Paso[]): { cliente: Cliente; llamadas: { url: string; init: RequestInit }[]; esperas: number[]; pases: boolean[]; altas: () => number } {
  const llamadas: { url: string; init: RequestInit }[] = [];
  const esperas: number[] = [];
  const pases: boolean[] = [];
  let altas = 0;
  const cliente = crearCliente({
    pase: async (forzar) => { pases.push(forzar); return forzar ? "pase-nuevo" : "pase"; },
    darDeAlta: async () => { altas++; },
    esperar: async (ms) => { esperas.push(ms); },
    tiempoMaximo: 20,
    fetch: (async (url: string, init: RequestInit) => {
      llamadas.push({ url, init });
      const paso = pasos.shift();
      if (paso === "colgado") {
        return new Promise((_, rechazar) => init.signal!.addEventListener("abort", () => rechazar(new DOMException("abortado", "AbortError"))));
      }
      if (paso instanceof Error) throw paso;
      return paso!;
    }) as typeof fetch,
  });
  return { cliente, llamadas, esperas, pases, altas: () => altas };
}

const cabecera = (init: RequestInit, nombre: string) => (init.headers as Record<string, string>)[nombre];

describe("cliente de la API", () => {
  it("pide el «antes» con el pase y devuelve el documento", async () => {
    const { cliente, llamadas } = preparar([respuesta(200, { id: "abc" })]);
    expect(await cliente.antes("s1", "abc")).toEqual({ id: "abc" });
    expect(llamadas[0].url).toBe("/api/sesiones/s1/setups/abc/antes");
    expect(cabecera(llamadas[0].init, "Authorization")).toBe("Bearer pase");
  });

  it("codifica los ids que van en la ruta: uno raro de la dirección no cambia de recurso (auditoría del 2026-10-28, §3.7)", async () => {
    const { cliente, llamadas } = preparar([respuesta(200, {}), respuesta(200, {})]);
    await cliente.finalReto("../cuenta");
    await cliente.resultadoReto("a/b", "c?d#e");
    expect(llamadas.map((l) => l.url)).toEqual(["/api/fondeo/..%2Fcuenta", "/api/sesiones/a%2Fb/setups/c%3Fd%23e/resultado"]);
  });

  it("reintenta un GET tras fallos de red, con esperas de 1 y 2 s", async () => {
    const { cliente, esperas } = preparar([new TypeError("fallo"), new TypeError("fallo"), respuesta(200, { id: "abc" })]);
    expect(await cliente.antes("s1", "abc")).toEqual({ id: "abc" });
    expect(esperas).toEqual([1000, 2000]);
  });

  it("si el servidor no responde, tras 3 reintentos da «tiempo»", async () => {
    const { cliente, esperas } = preparar(["colgado", "colgado", "colgado", "colgado"]);
    await expect(cliente.antes("s1", "abc")).rejects.toMatchObject({ codigo: "tiempo", pasajero: true });
    expect(esperas).toEqual([1000, 2000, 4000]);
  });

  it("un 500 también se reintenta", async () => {
    const { cliente } = preparar([respuesta(500, { error: "Error interno", codigo: "interno" }), respuesta(200, { id: "abc" })]);
    expect(await cliente.antes("s1", "abc")).toEqual({ id: "abc" });
  });

  it("ante un 401 renueva el pase una vez", async () => {
    const { cliente, pases, llamadas } = preparar([respuesta(401, { error: "Token no válido", codigo: "token" }), respuesta(200, { id: "u", anonimo: true })]);
    expect(await cliente.yo()).toEqual({ id: "u", anonimo: true });
    expect(pases).toEqual([false, true]);
    expect(cabecera(llamadas[1].init, "Authorization")).toBe("Bearer pase-nuevo");
  });

  it("ante «sin_alta» da de alta y repite", async () => {
    const { cliente, altas } = preparar([respuesta(403, { error: "Falta dar de alta la cuenta", codigo: "sin_alta" }), respuesta(200, { id: "u", anonimo: true })]);
    expect(await cliente.yo()).toEqual({ id: "u", anonimo: true });
    expect(altas()).toBe(1);
  });

  it("responder: un 409 devuelve el resultado ya guardado", async () => {
    const despues = { id: "abc", direccion: "compra" };
    const { cliente, llamadas } = preparar([respuesta(409, { error: "Este setup ya está respondido", codigo: "respondido", decision: "dudo", despues })]);
    expect(await cliente.responder("s1", "abc", "dudo")).toEqual(despues);
    expect(JSON.parse(llamadas[0].init.body as string)).toEqual({ sesion: "s1", setup: "abc", decision: "dudo" });
  });

  it("responder no reintenta por su cuenta y trae el Retry-After", async () => {
    const { cliente, llamadas } = preparar([respuesta(429, { error: "…", codigo: "limite_minuto" }, { "Retry-After": "40" })]);
    const error = await cliente.responder("s1", "abc", "dudo").catch((e) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({ estado: 429, codigo: "limite_minuto", reintentarEn: 40, pasajero: false });
    expect(llamadas).toHaveLength(1);
  });

  const QUE_CREA: [string, (c: Cliente) => Promise<unknown>][] = [
    ["una sesión", (c) => c.crearSesion({ tipo: "entrenamiento", nivel: 1, tamano: 20, filtros: {} })],
    ["un duelo", (c) => c.crearDuelo()],
    ["una revancha", (c) => c.revancha("abc")],
  ];

  it.each(QUE_CREA)("crear %s no se repite solo si se corta la conexión: pudo guardarse y saldría doble", async (_nombre, crear) => {
    const { cliente, llamadas, esperas } = preparar([new TypeError("fetch failed"), respuesta(201, {})]);
    await expect(crear(cliente)).rejects.toMatchObject({ codigo: "red" });
    expect(llamadas).toHaveLength(1);
    expect(esperas).toEqual([]);
  });

  it.each(QUE_CREA)("crear %s tampoco se repite si el servidor no contesta a tiempo", async (_nombre, crear) => {
    const { cliente, llamadas } = preparar(["colgado", respuesta(201, {})]);
    await expect(crear(cliente)).rejects.toMatchObject({ codigo: "tiempo" });
    expect(llamadas).toHaveLength(1);
  });

  it.each(QUE_CREA)("crear %s sí se repite una vez si el servidor dice que ha fallado: ahí no se guardó nada", async (_nombre, crear) => {
    const { cliente, llamadas } = preparar([respuesta(503, { codigo: "interno" }), respuesta(201, { id: "x" })]);
    await crear(cliente);
    expect(llamadas).toHaveLength(2);
  });

  it("crear sesión sin setups da «sin_setups» sin reintentar", async () => {
    const { cliente, llamadas } = preparar([respuesta(422, { error: "Ningún setup cumple esos filtros", codigo: "sin_setups" })]);
    await expect(cliente.crearSesion({ tipo: "entrenamiento", nivel: 1, tamano: 20, filtros: {} })).rejects.toMatchObject({ codigo: "sin_setups" });
    expect(llamadas).toHaveLength(1);
  });
});

describe("cliente: examen, progreso y cuenta (hito 5)", () => {
  it("examenActual: 204 → null; con examen, lo devuelve", async () => {
    const { cliente } = preparar([new Response(null, { status: 204 }), respuesta(200, { id: "e1", setups: ["a"], respondidos: [] })]);
    expect(await cliente.examenActual()).toBeNull();
    expect(await cliente.examenActual()).toMatchObject({ id: "e1" });
  });

  it("fusionar manda el pase del invitado en el cuerpo, nunca en la dirección", async () => {
    const { cliente, llamadas } = preparar([respuesta(200, { movidas: 2 })]);
    expect(await cliente.fusionar("pase-del-invitado")).toEqual({ movidas: 2 });
    expect(llamadas[0].url).toBe("/api/cuenta/fusionar");
    expect(llamadas[0].url).not.toContain("pase-del-invitado");
    expect(JSON.parse(llamadas[0].init.body as string)).toEqual({ paseInvitado: "pase-del-invitado" });
  });

  it("las respuestas 204 (edad, preferencias, borrar) no rompen", async () => {
    const { cliente, llamadas } = preparar([new Response(null, { status: 204 }), new Response(null, { status: 204 }), new Response(null, { status: 204 })]);
    await cliente.confirmarEdad();
    await cliente.guardarPreferencias('{"modo":"claro"}');
    await cliente.borrarCuenta();
    expect(llamadas.map((l) => `${l.init.method} ${l.url}`)).toEqual(["PUT /api/yo", "PUT /api/yo/preferencias", "DELETE /api/cuenta"]);
  });

  it("responder: 409 respondido sin resultado (examen) es un éxito; 409 examen_cerrado es un error", async () => {
    const { cliente } = preparar([respuesta(409, { codigo: "respondido", error: "…" }), respuesta(409, { codigo: "examen_cerrado", error: "Este examen ya está cerrado" })]);
    expect(await cliente.responder("e1", "a", "dudo")).toEqual({ ok: true });
    await expect(cliente.responder("e1", "b", "dudo")).rejects.toMatchObject({ estado: 409, codigo: "examen_cerrado" });
  });

  it("responder en un examen devuelve { ok: true }", async () => {
    const { cliente } = preparar([respuesta(201, { ok: true })]);
    expect(await cliente.responder("e1", "a", "dudo")).toEqual({ ok: true });
  });

  it("decisiones, historial, revisión y resultado piden sus rutas", async () => {
    const { cliente, llamadas } = preparar([
      respuesta(200, { decisiones: [], siguiente: null, version: 0 }), respuesta(200, []), respuesta(200, { id: "e1" }), respuesta(200, { id: "a" }),
    ]);
    await cliente.decisiones(12);
    await cliente.examenes("2026-09-01T00:00:00.000Z");
    await cliente.revision("e1");
    await cliente.resultado("e1", "a");
    expect(llamadas.map((l) => l.url)).toEqual([
      "/api/progreso/decisiones?desde=12", "/api/examenes?antes=2026-09-01T00%3A00%3A00.000Z", "/api/sesiones/e1/revision", "/api/sesiones/e1/setups/a/resultado",
    ]);
  });
});

describe("reto de fondeo", () => {
  it("decidirReto envía el riesgo al entrar y nada al no entrar", async () => {
    const { cliente, llamadas } = preparar([respuesta(201, { r: 1 }), respuesta(201, { r: -1 })]);
    await cliente.decidirReto("s", "x", 0.5);
    await cliente.decidirReto("s", "x", null);
    expect(llamadas.map((l) => JSON.parse(String(l.init.body)))).toEqual([
      { sesion: "s", setup: "x", decision: "entraria", riesgo: 0.5 },
      { sesion: "s", setup: "x", decision: "no_entraria" },
    ]);
    expect(llamadas[0].url).toBe("/api/respuestas");
  });

  it("un 409 «respondido» devuelve lo guardado; otro 409 es un error con su código", async () => {
    const guardada = { codigo: "respondido", error: "ya", r: 2, cambio: 100 };
    const { cliente } = preparar([respuesta(409, guardada), respuesta(409, { codigo: "fuera_de_turno", error: "no toca" })]);
    expect(await cliente.decidirReto("s", "x", 1)).toMatchObject({ r: 2, cambio: 100 });
    await expect(cliente.decidirReto("s", "y", 1)).rejects.toMatchObject({ codigo: "fuera_de_turno", estado: 409 });
  });

  it("retoActual con 204 es null; abandonar devuelve el final", async () => {
    const { cliente, llamadas } = preparar([respuesta(204), respuesta(200, { final: { motivo: "abandonado", pct: 1 } })]);
    expect(await cliente.retoActual()).toBeNull();
    expect(await cliente.abandonarReto("r1")).toEqual({ motivo: "abandonado", pct: 1 });
    expect(llamadas.map((l) => [l.init.method, l.url])).toEqual([["GET", "/api/fondeo/actual"], ["POST", "/api/fondeo/r1/abandonar"]]);
  });
});

describe("reto diario y avisos", () => {
  it("las rutas del reto diario", async () => {
    const estado = { fecha: "2026-10-12", numero: 1, setups: [], sesion: null, respondidos: 0, completado: false, racha: 0, rachaMaxima: 0 };
    const { cliente, llamadas } = preparar([respuesta(200, estado), respuesta(201, { sesion: "s", setups: ["a"] }), respuesta(200, { fecha: "2026-10-12" }),
      respuesta(200, []), respuesta(200, [])]);
    expect(await cliente.diario("2026-10-12")).toEqual(estado);
    expect(await cliente.empezarDiario("2026-10-12")).toEqual({ sesion: "s", setups: ["a"] });
    await cliente.resultadoDiario("2026-10-12");
    await cliente.diarios();
    await cliente.diarios("2026-10-01");
    expect(llamadas.map((l) => `${l.init.method} ${l.url}`)).toEqual([
      "GET /api/diario?fecha=2026-10-12", "POST /api/diario", "GET /api/diario/2026-10-12/resultado", "GET /api/diarios", "GET /api/diarios?antes=2026-10-01",
    ]);
    expect(JSON.parse(String(llamadas[1].init.body))).toEqual({ fecha: "2026-10-12" });
  });

  it("responderDiario: la 5.ª dice completado; un 409 «respondido» vale como enviado; fecha_fuera es un error", async () => {
    const { cliente, llamadas } = preparar([respuesta(201, { ok: true }), respuesta(201, { ok: true, completado: true }),
      respuesta(409, { codigo: "respondido", error: "ya" }), respuesta(409, { codigo: "fecha_fuera", error: "fuera" })]);
    expect(await cliente.responderDiario("s", "a", "entraria")).toEqual({ completado: false });
    expect(await cliente.responderDiario("s", "b", "dudo")).toEqual({ completado: true });
    expect(await cliente.responderDiario("s", "a", "entraria")).toEqual({ completado: false });
    await expect(cliente.responderDiario("s", "c", "no_entraria")).rejects.toMatchObject({ codigo: "fecha_fuera", estado: 409 });
    expect(JSON.parse(String(llamadas[0].init.body))).toEqual({ sesion: "s", setup: "a", decision: "entraria" });
  });

  it("los avisos: la clave pública, guardar y borrar la suscripción", async () => {
    const { cliente, llamadas } = preparar([respuesta(200, { clave: "BClave" }), new Response(null, { status: 204 }), new Response(null, { status: 204 })]);
    expect(await cliente.claveAvisos()).toBe("BClave");
    const s = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" }, zona: "Europe/Madrid", horaAviso: "09:00", recordatorio: true };
    await cliente.guardarSuscripcion(s);
    await cliente.borrarSuscripcion(s.endpoint);
    expect(llamadas.map((l) => `${l.init.method} ${l.url}`)).toEqual(["GET /api/push/clave", "PUT /api/push/suscripcion", "DELETE /api/push/suscripcion"]);
    expect(JSON.parse(String(llamadas[1].init.body))).toEqual(s);
    expect(JSON.parse(String(llamadas[2].init.body))).toEqual({ endpoint: s.endpoint });
  });
});
