import type { SetupAntes } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { type Cliente, ErrorApi } from "../api/cliente";
import type { ResultadoSetup } from "../api/tipos";
import { MotorSesion } from "./motor";
import { clienteQuieto } from "../test/renderizar";
import type { Almacen, EnvioPendiente, SesionGuardada } from "./tipos";

const antesFalso = (id: string) => ({ id, activo: "xauusd", stop: 4.2, velas: {} }) as unknown as SetupAntes;
const resultadoFalso = (id: string) => ({ id, direccion: "compra", compra: { r: 1.5, toca: "objetivo", minutos: 10 }, venta: { r: -1, toca: "stop", minutos: 10 }, velas: {} }) as unknown as ResultadoSetup;

function almacenMemoria(): Almacen {
  const d = new Map<string, unknown>();
  return {
    leerSesion: async () => d.get("sesion") as SesionGuardada | undefined,
    guardarSesion: async (s) => void d.set("sesion", structuredClone(s)),
    borrarSesion: async () => void d.delete("sesion"),
    leerAntes: async (id) => d.get(`antes:${id}`) as SetupAntes | undefined,
    guardarAntes: async (id, a) => void d.set(`antes:${id}`, a),
    borrarAntes: async (ids) => ids.forEach((id) => d.delete(`antes:${id}`)),
    leerCola: async () => (d.get("cola") as EnvioPendiente[] | undefined) ?? [],
    guardarCola: async (c) => void d.set("cola", structuredClone(c)),
    leerAparcadas: async () => (d.get("aparcadas") as SesionGuardada[] | undefined) ?? [],
    guardarAparcadas: async (a) => void d.set("aparcadas", structuredClone(a)),
  };
}

/** Cliente falso: los errores se ponen en cola y salen en orden en cada llamada. */
function clienteFalso({ setups = 10 } = {}) {
  const llamadas = { antes: [] as string[], responder: [] as string[] };
  const erroresAntes = new Map<string, ErrorApi>();
  const erroresResponder: (ErrorApi | null)[] = [];
  let fallarSiempre: ErrorApi | null = null;
  const cliente: Cliente = {
    ...clienteQuieto,
    yo: async () => ({ id: "u", anonimo: false, respondidos: 0, mayorEdad: true }),
    alta: async () => {},
    crearSesion: async (p) => {
      if (p.tipo === "examen") throw new Error("Cada prueba de examen pone su crearSesion");
      return { id: `s-${p.nivel}`, setups: Array.from({ length: Math.min(p.tamano, setups) }, (_, i) => `setup${i}`) };
    },
    antes: async (_s, setup) => {
      llamadas.antes.push(setup);
      const e = erroresAntes.get(setup);
      if (e) throw e;
      return antesFalso(setup);
    },
    responder: async (_s, setup) => {
      llamadas.responder.push(setup);
      if (fallarSiempre) throw fallarSiempre;
      const e = erroresResponder.shift();
      if (e) throw e;
      return resultadoFalso(setup);
    },
  };
  return { cliente, llamadas, erroresAntes, erroresResponder, fallarSiempre: (e: ErrorApi | null) => { fallarSiempre = e; } };
}

const pausa = () => new Promise((r) => setTimeout(r, 0));
async function hasta(condicion: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (condicion()) return;
    await pausa();
  }
  throw new Error("La condición no se cumplió");
}
const esperarNunca = () => new Promise<void>(() => {});   // la cola queda dormida hasta reanudar()
const RED = new ErrorApi(0, "red", "sin red");
/** El «antes» de un examen que espera a que se conteste uno anterior del mismo activo. */
const ESPERA = new ErrorApi(403, "espera_anterior", "Responde antes el setup anterior de este activo");

describe("motor de sesión", () => {
  it("al empezar crea la sesión y descarga los 5 primeros setups (no más)", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    expect(await m.empezar({ nivel: 1, tamano: 10, filtros: {} })).toBe(true);
    await hasta(() => Object.keys(m.obtener().antes).length === 5);
    expect(f.llamadas.antes).toEqual(["setup0", "setup1", "setup2", "setup3", "setup4"]);
    expect(m.obtener().fase).toBe("en_curso");
    expect(m.actual()).toBe("setup0");
  });

  it("responder guarda, envía y trae el resultado; entonces descarga el 6.º", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    const llegadas: string[] = [];
    m.alLlegar((s) => llegadas.push(s));
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await m.responder("entraria");
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    expect(m.obtener().sesion?.respuestas.setup0?.resultado?.id).toBe("setup0");
    expect(llegadas).toEqual(["setup0"]);
    await hasta(() => f.llamadas.antes.includes("setup5"));
  });

  it("responder guarda los euros de 1 R del setup (1 lote), para cuando su «antes» ya no esté", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => !!m.obtener().antes.setup0);
    await m.responder("entraria");
    expect(m.obtener().sesion?.respuestas.setup0?.eurosPorR).toBeCloseTo(361.2);   // 4,20 $ × 100 onzas × 0,86
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    await m.siguiente();
    expect(m.obtener().antes.setup0).toBeUndefined();
    expect(m.obtener().sesion?.respuestas.setup0?.eurosPorR).toBeCloseTo(361.2);
  });

  it("un doble toque guarda una sola respuesta", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await Promise.all([m.responder("entraria"), m.responder("no_entraria")]);
    await hasta(() => m.obtener().pendientes === 0);
    expect(f.llamadas.responder).toEqual(["setup0"]);
    expect(m.obtener().sesion?.respuestas.setup0?.decision).toBe("entraria");
  });

  it("sin conexión la respuesta queda pendiente y se envía al reanudar", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.fallarSiempre(RED);
    await m.responder("dudo");
    await hasta(() => m.obtener().sinConexion);
    expect(m.obtener().sesion?.respuestas.setup0?.estado).toBe("pendiente");
    f.fallarSiempre(null);
    m.reanudar();
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    expect(m.obtener().sinConexion).toBe(false);
  });

  it("con el límite por minuto espera lo que dice el servidor y reenvía, sin avisar", async () => {
    const f = clienteFalso();
    const esperas: number[] = [];
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: async (ms) => { esperas.push(ms); } });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(429, "limite_minuto", "…", 40));
    await m.responder("dudo");
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    expect(esperas).toContain(40_000);
    expect(m.obtener().sinConexion).toBe(false);
  });

  it("mientras espera por el límite por minuto, el estado lo dice («ritmo»); al enviar, se quita", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(429, "limite_minuto", "…", 40));
    await m.responder("dudo");
    await hasta(() => m.obtener().ritmo);
    expect(m.obtener().sinConexion).toBe(false);
    m.reanudar();
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    expect(m.obtener().ritmo).toBe(false);
  });

  it("una descarga frenada por el límite por minuto no se toma por falta de conexión", async () => {
    const f = clienteFalso();
    f.erroresAntes.set("setup2", new ErrorApi(429, "limite_minuto", "…", 30));
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => m.obtener().ritmo);
    expect(m.obtener().sinConexion).toBe(false);
    f.erroresAntes.delete("setup2");
    m.reanudar();
    await hasta(() => !!m.obtener().antes.setup2);
    expect(m.obtener().ritmo).toBe(false);
  });

  it("con el límite diario se detiene y lo indica", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(429, "limite_dia", "…", 3600));
    await m.responder("dudo");
    await hasta(() => m.obtener().limiteDia);
    expect(f.llamadas.responder).toEqual(["setup0"]);
  });

  it("el invitado que llega a 15 (403 limite_invitado): el setup vuelve a quedar sin responder, sin reintentos", async () => {
    const f = clienteFalso();
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(403, "limite_invitado", "Has usado tus 20 setups de prueba"));
    await m.responder("dudo");
    await hasta(() => m.obtener().limiteInvitado);
    await hasta(() => !m.obtener().sesion?.respuestas.setup0);   // al registrarse se podrá responder
    expect((await almacen.leerSesion())?.respuestas.setup0).toBeUndefined();
    expect(m.obtener().pendientes).toBe(0);
    expect(f.llamadas.responder).toEqual(["setup0"]);
  });

  it("responder a un examen ya cerrado (409 examen_cerrado) no se reintenta", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(409, "examen_cerrado", "Este examen ya está cerrado"));
    await m.responder("dudo");
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "fallida");
    expect(m.obtener().pendientes).toBe(0);
  });

  it("un setup que está en tu examen, reto o duelo abierto (409 reservado) no se reintenta (auditoría del 2026-11-04)", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(409, "reservado", "Este setup está en tu examen, reto o duelo abierto"));
    await m.responder("dudo");
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "fallida");
    expect(m.obtener().pendientes).toBe(0);
    expect(f.llamadas.responder).toEqual(["setup0"]);
  });

  it("examen: pide solo { tipo: \"examen\" }, lo guarda de 30 y de nivel 2, y la respuesta no trae resultado", async () => {
    const f = clienteFalso();
    const pedidas: unknown[] = [];
    const cliente = { ...f.cliente, crearSesion: async (p: unknown) => { pedidas.push(p); return { id: "e1", setups: ["a", "b"] }; },
                      responder: async () => ({ ok: true as const }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    expect(pedidas).toStrictEqual([{ tipo: "examen" }]);
    expect(m.obtener().sesion).toMatchObject({ tipo: "examen", nivel: 2, tamano: 30, filtros: {}, ids: ["a", "b"] });
    await m.responder("compra");
    await hasta(() => m.obtener().sesion?.respuestas.a?.estado === "enviada");
    expect(m.obtener().sesion!.respuestas.a).toMatchObject({ decision: "compra", estado: "enviada" });
    expect(m.obtener().sesion!.respuestas.a).not.toHaveProperty("resultado");
  });

  it("terminarExamen espera a que la cola se vacíe antes de cerrar (Review Focus 1)", async () => {
    const f = clienteFalso();
    const orden: string[] = [];
    let soltar!: () => void;
    const cliente = {
      ...f.cliente,
      crearSesion: async () => ({ id: "e1", setups: ["a"] }),
      responder: () => new Promise<{ ok: true }>((listo) => { soltar = () => { orden.push("respuesta"); listo({ ok: true }); }; }),
      terminarExamen: async () => { orden.push("terminar"); return {} as never; },
    };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await m.responder("dudo");
    const cerrando = m.terminarExamen();
    await pausa();
    soltar();
    expect(await cerrando).toEqual({ id: "e1", puntuacion: null });
    expect(orden).toEqual(["respuesta", "terminar"]);
    expect(m.obtener().fase).toBe("sin_sesion");
  });

  it("terminarExamen sin conexión lo dice (no se queda esperando)", async () => {
    const f = clienteFalso();
    f.fallarSiempre(new ErrorApi(0, "red", "No hay conexión con el servidor"));
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a"] }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await m.responder("dudo");
    await expect(m.terminarExamen()).rejects.toMatchObject({ codigo: "red" });
  });

  /** Cerrar el examen con un límite de tiempo: si se queda esperando, da «colgado» en vez de agotar el tiempo de la prueba. */
  const cerrarSinColgarse = (m: MotorSesion) =>
    Promise.race([m.terminarExamen().catch((e: unknown) => e), new Promise((listo) => setTimeout(() => listo("colgado"), 200))]);

  it("terminarExamen con el tope del día lo dice (no se queda cargando) y las respuestas siguen guardadas", async () => {
    const f = clienteFalso();
    f.fallarSiempre(new ErrorApi(429, "limite_dia", "Has llegado al máximo de setups de hoy"));
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a", "b"] }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await m.responder("dudo");
    await hasta(() => m.obtener().limiteDia);
    expect(await cerrarSinColgarse(m)).toMatchObject({ codigo: "limite_dia" });
    expect(m.obtener()).toMatchObject({ pendientes: 1, fase: "en_curso", sesion: { id: "e1" } });
  });

  it("terminarExamen vuelve a probar: pasado el tope del día, manda lo que quedaba y cierra", async () => {
    const f = clienteFalso();
    f.fallarSiempre(new ErrorApi(429, "limite_dia", "Has llegado al máximo de setups de hoy"));
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a", "b"] }), terminarExamen: async () => ({}) as never };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await m.responder("dudo");
    expect(await cerrarSinColgarse(m)).toMatchObject({ codigo: "limite_dia" });
    f.fallarSiempre(null);
    expect(await cerrarSinColgarse(m)).toEqual({ id: "e1", puntuacion: null });
    expect(m.obtener()).toMatchObject({ pendientes: 0, fase: "sin_sesion", limiteDia: false });
  });

  it("terminarExamen con un error que no es de red tampoco se queda esperando", async () => {
    const f = clienteFalso();
    f.fallarSiempre(new ErrorApi(403, "prohibido", "No puedes hacer esto"));
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a"] }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await m.responder("dudo");
    expect(await cerrarSinColgarse(m)).toMatchObject({ codigo: "prohibido" });
  });

  it("volver a la app reintenta lo que el tope del día había parado", async () => {
    const f = clienteFalso();
    f.fallarSiempre(new ErrorApi(429, "limite_dia", "Has llegado al máximo de setups de hoy"));
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await m.responder("dudo");
    await hasta(() => m.obtener().limiteDia);
    f.fallarSiempre(null);
    m.reanudar();
    await hasta(() => m.obtener().pendientes === 0);
    expect(m.obtener().limiteDia).toBe(false);
  });

  it("examen: un setup que el servidor aún no entrega (uno anterior del mismo activo sin enviar) se pide al enviar la respuesta", async () => {
    const f = clienteFalso();
    f.erroresAntes.set("b", ESPERA);
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a", "b"] }), responder: async () => ({ ok: true as const }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await hasta(() => f.llamadas.antes.includes("b"));
    for (let i = 0; i < 5; i++) await pausa();
    expect(m.obtener().fase).toBe("en_curso");
    expect(m.obtener().antes.b).toBeUndefined();
    expect(m.obtener().sesion?.saltados).toEqual([]);   // el anterior está en pantalla, sin contestar: se espera, no se salta
    f.erroresAntes.delete("b");
    await m.responder("compra");
    await hasta(() => !!m.obtener().antes.b);
    expect(m.obtener().fase).toBe("en_curso");
  });

  it("examen: si la espera llega tarde, con la respuesta anterior ya enviada, no da el examen por terminado: lo pide otra vez", async () => {
    const f = clienteFalso();
    // el «antes» de b se pide a la vez que se envía la respuesta de a, y el servidor lo mira antes de guardarla
    let rechazarB: (e: ErrorApi) => void = () => {};
    let confirmarA: () => void = () => {};
    let pedidasB = 0;
    const cliente: Cliente = {
      ...f.cliente,
      crearSesion: async () => ({ id: "e1", setups: ["a", "b", "c"] }),
      responder: () => new Promise((si) => { confirmarA = () => si({ ok: true as const }); }),
      antes: async (_s, setup) => {
        if (setup !== "b") return antesFalso(setup);
        pedidasB++;
        if (pedidasB === 1) throw ESPERA;                                          // al empezar: a está sin contestar
        if (pedidasB === 2) return new Promise((_, no) => { rechazarB = no; });   // en vuelo mientras llega la respuesta de a
        return antesFalso(setup);
      },
    };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    const avisos: string[] = [];   // ni «terminada» ni «sin conexión» en ningún momento
    m.suscribir((e) => { if (e.fase !== "en_curso" || e.sinConexion) avisos.push(e.sinConexion ? "sin conexión" : e.fase); });
    await hasta(() => pedidasB === 1);
    await m.responder("compra");
    await m.siguiente();   // el examen pasa al siguiente sin esperar al servidor
    await hasta(() => pedidasB === 2);
    confirmarA();
    await hasta(() => m.obtener().sesion?.respuestas.a?.estado === "enviada" && m.obtener().pendientes === 0);
    rechazarB(ESPERA);
    await hasta(() => !!m.obtener().antes.b);
    expect(avisos).toEqual([]);
    expect(m.obtener().sesion?.saltados).toEqual([]);
    expect(m.actual()).toBe("b");
  });

  it("examen: si el anterior del mismo activo no se pudo descargar (404), el que espera por él se salta y el examen sigue", async () => {
    const f = clienteFalso();
    f.erroresAntes.set("a", new ErrorApi(404, "no_encontrado", "No encontrado"));
    f.erroresAntes.set("b", ESPERA);
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a", "b", "c"] }), responder: async () => ({ ok: true as const }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await hasta(() => !!m.obtener().antes.c);
    expect(m.obtener().sesion?.saltados).toEqual(["a", "b"]);
    expect(m.actual()).toBe("c");
    expect(m.obtener().fase).toBe("en_curso");
  });

  it("examen: si la respuesta del anterior no se pudo guardar (400), el que espera por él se salta y el examen sigue", async () => {
    const f = clienteFalso();
    f.erroresAntes.set("b", ESPERA);
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a", "b", "c"] }),
      responder: async (_s: string, setup: string) => { if (setup === "a") throw new ErrorApi(400, "peticion", "Petición no válida"); return { ok: true as const }; } };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    await hasta(() => f.llamadas.antes.includes("b"));
    await m.responder("compra");
    await m.siguiente();
    await hasta(() => m.obtener().sesion?.respuestas.a?.estado === "fallida");
    await hasta(() => m.actual() === "c" && !!m.obtener().antes.c);
    expect(m.obtener().sesion?.saltados).toEqual(["b"]);
    expect(m.obtener().fase).toBe("en_curso");
  });

  it("continuarExamen rehace la sesión en el primer setup sin responder", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.continuarExamen({ id: "e1", nivel: 1, tamano: 30, filtros: {}, setups: ["a", "b", "c"], respondidos: ["a"] });
    expect(m.obtener().sesion).toMatchObject({ id: "e1", tipo: "examen", ids: ["a", "b", "c"], indice: 1 });
    expect(m.actual()).toBe("b");
    expect(m.obtener().fase).toBe("en_curso");
  });

  it("continuarExamen con 12 respondidas en el servidor descarga los siguientes y no da el examen por terminado (revisión final)", async () => {
    const f = clienteFalso({ setups: 30 });
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    const setups = Array.from({ length: 30 }, (_, i) => `setup${i}`);
    await m.continuarExamen({ id: "e1", nivel: 1, tamano: 30, filtros: {}, setups, respondidos: setups.slice(0, 12) });
    await hasta(() => f.llamadas.antes.length >= 5);
    expect(f.llamadas.antes.slice(0, 5)).toEqual(["setup12", "setup13", "setup14", "setup15", "setup16"]);
    expect(m.obtener().fase).toBe("en_curso");
  });

  it("si el examen ya está cerrado en el servidor (409 examen_cerrado), lo indica para ir a su revisión", async () => {
    const f = clienteFalso();
    const cliente = { ...f.cliente, crearSesion: async () => ({ id: "e1", setups: ["a", "b"] }) };
    const m = new MotorSesion({ cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ tipo: "examen" });
    f.erroresResponder.push(new ErrorApi(409, "examen_cerrado", "Este examen ya está cerrado"));
    await m.responder("dudo");
    await hasta(() => m.obtener().examenCerrado);
  });

  it("un setup que no existe (404) se salta", async () => {
    const f = clienteFalso();
    f.erroresAntes.set("setup1", new ErrorApi(404, "no_encontrado", "No encontrado"));
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => m.obtener().sesion?.saltados.includes("setup1") ?? false);
    await m.responder("dudo");
    await m.siguiente();
    expect(m.actual()).toBe("setup2");
  });

  it("sin conexión solo se pueden responder los 5 descargados", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => Object.keys(m.obtener().antes).length === 5);
    f.fallarSiempre(RED);
    for (let i = 0; i < 5; i++) {
      await m.responder("dudo");
      await m.siguiente();
    }
    await pausa();
    expect(m.actual()).toBe("setup5");
    expect(m.obtener().antes.setup5).toBeUndefined();
    expect(f.llamadas.antes).not.toContain("setup5");
    expect(m.obtener().pendientes).toBe(5);
  });

  it("tras recargar con respuestas en cola, las envía", async () => {
    const almacen = almacenMemoria();
    const f = clienteFalso();
    const primero = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await primero.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.fallarSiempre(RED);
    await primero.responder("entraria");
    await hasta(() => primero.obtener().sinConexion);
    f.fallarSiempre(null);
    const segundo = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });   // «recarga»
    await segundo.cargar();
    expect(segundo.obtener().cargado).toBe(true);
    await hasta(() => segundo.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    expect(segundo.obtener().pendientes).toBe(0);
  });

  it("terminar borra la sesión y sus gráficos pero conserva la cola", async () => {
    const almacen = almacenMemoria();
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => Object.keys(m.obtener().antes).length === 5);
    f.fallarSiempre(RED);
    await m.responder("dudo");
    await m.terminar();
    expect(await almacen.leerSesion()).toBeUndefined();
    expect(await almacen.leerAntes("setup0")).toBeUndefined();
    expect(await almacen.leerCola()).toHaveLength(1);
    expect(m.obtener().fase).toBe("sin_sesion");
  });

  it("borrar la sesión mientras llega la respuesta de un setup no la resucita al recargar (e2e invitado:38)", async () => {
    const almacen = almacenMemoria();
    const f = clienteFalso();
    let llegar: (() => void) | null = null;
    const responder = f.cliente.responder;
    f.cliente.responder = async (...a) => {
      await new Promise<void>((listo) => { llegar = listo; });
      return responder(...a);
    };
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => Object.keys(m.obtener().antes).length === 5);
    await m.responder("dudo");
    await hasta(() => llegar !== null);
    // el borrado del dispositivo tarda (IndexedDB): la respuesta llega justo en ese hueco
    const borrarSesion = almacen.borrarSesion;
    almacen.borrarSesion = async () => {
      await borrarSesion();
      llegar!();
      await hasta(() => m.obtener().pendientes === 0);
    };
    await m.borrar(m.obtener().sesion!.id);
    expect(m.obtener().sesion).toBeNull();
    expect(await almacen.leerSesion()).toBeUndefined();
  });

  it("si no hay setups con esos filtros, lo dice y no crea sesión", async () => {
    const f = clienteFalso();
    f.cliente.crearSesion = async () => { throw new ErrorApi(422, "sin_setups", "Ningún setup cumple esos filtros"); };
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    expect(await m.empezar({ nivel: 1, tamano: 20, filtros: {} })).toBe(false);
    expect(m.obtener().errorCreacion?.error.codigo).toBe("sin_setups");
    expect(m.obtener().errorCreacion?.tipo).toBe("entrenamiento");   // con su modo: Entrenar lo enseña solo en él
    expect(m.obtener().fase).toBe("sin_sesion");
  });

  it("una sesión más corta que lo pedido termina tras su último setup", async () => {
    const f = clienteFalso({ setups: 3 });
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 2, tamano: 20, filtros: {} });
    for (let i = 0; i < 3; i++) {
      await m.responder("no_operar");
      await m.siguiente();
    }
    expect(m.obtener().fase).toBe("terminada");
  });
});

describe("motor de sesión: casos de la revisión final", () => {
  it("empezar otra sesión mientras se descarga un setup de la anterior: la nueva descarga los suyos", async () => {
    const f = clienteFalso();
    let soltar: () => void = () => {};
    const puerta = new Promise<void>((r) => { soltar = r; });
    const antesOriginal = f.cliente.antes;
    f.cliente.antes = async (sesion, setup) => {
      if (sesion === "s-1") await puerta;   // la descarga de la primera sesión se queda a medias
      return antesOriginal(sesion, setup);
    };
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await m.empezar({ nivel: 2, tamano: 10, filtros: {} });
    soltar();
    await hasta(() => Object.keys(m.obtener().antes).length === 5);
    expect(m.obtener().sesion?.id).toBe("s-2");
  });

  it.each([
    ["el límite de ritmo (429)", new ErrorApi(429, "limite_ritmo", "…", 7), 7000],
    ["un pase caducado (401)", new ErrorApi(401, "token", "…"), 1000],
    ["el servicio de acceso caído (503)", new ErrorApi(503, "acceso_caido", "…"), 1000],
  ])("una respuesta rechazada por %s no se pierde: se reintenta", async (_n, error, espera) => {
    const f = clienteFalso();
    const esperas: number[] = [];
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: async (ms) => { esperas.push(ms); } });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(error);
    await m.responder("dudo");
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "enviada");
    expect(esperas).toContain(espera);
  });

  it("una respuesta que el servidor no puede resolver (400) queda como fallida", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(400, "peticion", "…"));
    await m.responder("dudo");
    await hasta(() => m.obtener().sesion?.respuestas.setup0?.estado === "fallida");
    expect(m.obtener().pendientes).toBe(0);
  });

  it("si falla la descarga del setup actual, se reintenta sola", async () => {
    const f = clienteFalso();
    let fallar = true;
    const antesOriginal = f.cliente.antes;
    f.cliente.antes = async (sesion, setup) => {
      if (fallar && setup === "setup0") {
        fallar = false;
        throw RED;
      }
      return antesOriginal(sesion, setup);
    };
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: async () => {} });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => m.obtener().antes.setup0 !== undefined);
    expect(m.obtener().sinConexion).toBe(false);
  });

  it("si los setups que faltan (404) agotan la ventana de 5, la sesión termina en vez de quedarse cargando", async () => {
    const f = clienteFalso();
    for (let i = 0; i < 5; i++) f.erroresAntes.set(`setup${i}`, new ErrorApi(404, "no_encontrado", "No encontrado"));
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    await hasta(() => m.obtener().fase === "terminada");
  });
});

describe("motor: varias sesiones a medias", () => {
  /** Cada sesión, con su id y sus setups propios (A0, A1…, B0, B1…). */
  function conSesionesDistintas(f: ReturnType<typeof clienteFalso>) {
    let n = 0;
    f.cliente.crearSesion = async (p) => {
      const letra = "ABCDEFGH"[n++];
      return { id: `ses${letra}`, setups: Array.from({ length: p.tipo === "examen" ? 30 : p.tamano }, (_, i) => `${letra}${i}`) };
    };
    return f;
  }
  const nueva = { nivel: 1 as const, tamano: 10, filtros: {} };

  it("empezar otra con una a medias la aparca, con su número y sus respuestas", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    await m.responder("entraria");
    await hasta(() => m.obtener().sesion?.respuestas.A0?.estado === "enviada");
    await m.empezar({ ...nueva, filtros: { activos: ["eurusd"] } });
    expect(m.obtener().sesion).toMatchObject({ id: "sesB", numero: 2 });
    expect(m.obtener().aparcadas).toEqual([expect.objectContaining({ id: "sesA", numero: 1, indice: 0 })]);
    expect(m.obtener().aparcadas[0].respuestas.A0).toMatchObject({ estado: "enviada" });
    expect(await almacen.leerAparcadas()).toEqual([expect.objectContaining({ id: "sesA" })]);
    expect(await almacen.leerAntes("A1")).toBeDefined();   // sus gráficos descargados se conservan
  });

  it("cambiarA retoma la aparcada donde iba y aparca la activa", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar(nueva);
    await m.responder("entraria");
    await m.siguiente();
    await m.empezar(nueva);
    await m.cambiarA("sesA");
    expect(m.obtener().sesion).toMatchObject({ id: "sesA", indice: 1 });
    expect(m.actual()).toBe("A1");
    await hasta(() => !!m.obtener().antes.A1);
    expect(m.obtener().aparcadas.map((s) => s.id)).toEqual(["sesB"]);
  });

  it("abandonar borra la activa y sus gráficos; las aparcadas siguen", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    await m.empezar(nueva);
    await hasta(() => !!m.obtener().antes.B0);
    await m.abandonar();
    expect(m.obtener()).toMatchObject({ fase: "sin_sesion", sesion: null });
    expect(await almacen.leerSesion()).toBeUndefined();
    expect(await almacen.leerAntes("B0")).toBeUndefined();
    expect(m.obtener().aparcadas.map((s) => s.id)).toEqual(["sesA"]);
  });

  it("borrar una aparcada la quita con sus gráficos; la activa sigue igual", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    await hasta(() => !!m.obtener().antes.A0);
    await m.empezar(nueva);
    await hasta(() => !!m.obtener().antes.B0);
    await m.borrar("sesA");
    expect(m.obtener().aparcadas).toEqual([]);
    expect(await almacen.leerAparcadas()).toEqual([]);
    expect(await almacen.leerAntes("A0")).toBeUndefined();
    expect(m.obtener()).toMatchObject({ fase: "en_curso", sesion: expect.objectContaining({ id: "sesB" }) });
    expect(await almacen.leerAntes("B0")).toBeDefined();
    expect(await m.empezar(nueva)).toBe(true);
    expect(m.obtener().sesion).toMatchObject({ id: "sesC", numero: 1 });   // su número queda libre
  });

  it("borrar la activa es como abandonarla; las aparcadas siguen", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    await m.empezar(nueva);
    await hasta(() => !!m.obtener().antes.B0);
    await m.borrar("sesB");
    expect(m.obtener()).toMatchObject({ fase: "sin_sesion", sesion: null });
    expect(await almacen.leerSesion()).toBeUndefined();
    expect(await almacen.leerAntes("B0")).toBeUndefined();
    expect(m.obtener().aparcadas.map((s) => s.id)).toEqual(["sesA"]);
  });

  it("al borrar una aparcada, lo que ya respondió en ella se sigue enviando", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar(nueva);
    f.erroresResponder.push(RED);            // la respuesta se queda en la cola
    await m.responder("entraria");
    await hasta(() => m.obtener().sinConexion);
    await m.empezar(nueva);
    await m.borrar("sesA");
    m.reanudar();
    await hasta(() => m.obtener().pendientes === 0);
    expect(f.llamadas.responder).toEqual(["A0", "A0"]);
    expect(m.obtener().aparcadas).toEqual([]);
  });

  it("borrar una aparcada no borra los gráficos que comparte con otra sesión", async () => {
    const f = clienteFalso();
    let n = 0;
    f.cliente.crearSesion = async () => ({ id: `ses${++n}`, setups: n === 1 ? ["X0", "comun"] : ["comun", "Y1"] });
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    await m.empezar(nueva);
    await hasta(() => !!m.obtener().antes.comun);
    await m.borrar("ses1");
    expect(await almacen.leerAntes("X0")).toBeUndefined();
    expect(await almacen.leerAntes("comun")).toBeDefined();
  });

  it("con 5 a medias no deja empezar otra (sin llamar al servidor); el número es el más bajo libre", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    for (let i = 0; i < 5; i++) expect(await m.empezar(nueva)).toBe(true);
    expect(await m.empezar(nueva)).toBe(false);
    expect(m.obtener().errorCreacion?.error.codigo).toBe("demasiadas_sesiones");
    expect(m.obtener().sesion?.id).toBe("sesE");
    await m.cambiarA("sesB");
    await m.abandonar();                     // queda libre el 2
    expect(await m.empezar(nueva)).toBe(true);
    expect(m.obtener().sesion).toMatchObject({ id: "sesF", numero: 2 });
  });

  it("una sesión terminada no se aparca: se descarta al empezar otra", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ ...nueva, tamano: 1 });
    await m.responder("entraria");
    await m.siguiente();
    expect(m.obtener().fase).toBe("terminada");
    await m.empezar(nueva);
    expect(m.obtener().aparcadas).toEqual([]);
    expect(m.obtener().sesion?.numero).toBe(1);
  });

  it("el resultado que llega tarde de una aparcada se guarda en ella", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    f.erroresResponder.push(RED);            // la primera respuesta se queda en la cola
    await m.responder("entraria");
    await hasta(() => m.obtener().sinConexion);
    await m.empezar(nueva);
    m.reanudar();
    await hasta(() => m.obtener().pendientes === 0);
    expect(m.obtener().aparcadas[0].respuestas.A0).toMatchObject({ estado: "enviada" });
    expect((await almacen.leerAparcadas())[0].respuestas.A0).toMatchObject({ estado: "enviada" });
  });

  it("al cargar recupera las aparcadas", async () => {
    const f = conSesionesDistintas(clienteFalso());
    const almacen = almacenMemoria();
    const m = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await m.empezar(nueva);
    await m.empezar(nueva);
    const otro = new MotorSesion({ cliente: f.cliente, almacen, esperar: esperarNunca });
    await otro.cargar();
    expect(otro.obtener().sesion?.id).toBe("sesB");
    expect(otro.obtener().aparcadas.map((s) => s.id)).toEqual(["sesA"]);
  });
});
