import type { SetupAntes } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import { type Cliente, ErrorApi } from "../api/cliente";
import type { ResultadoSetup } from "../api/tipos";
import { MotorSesion } from "./motor";
import { clienteQuieto } from "../test/renderizar";
import type { Almacen, EnvioPendiente, SesionGuardada } from "./tipos";

const antesFalso = (id: string) => ({ id, velas: {} }) as unknown as SetupAntes;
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
    crearSesion: async (p) => ({ id: `s-${p.nivel}`, setups: Array.from({ length: Math.min(p.tamano, setups) }, (_, i) => `setup${i}`) }),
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

  it("con el límite diario se detiene y lo indica", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(429, "limite_dia", "…", 3600));
    await m.responder("dudo");
    await hasta(() => m.obtener().limiteDia);
    expect(f.llamadas.responder).toEqual(["setup0"]);
  });

  it("el invitado que llega a 15 (403 limite_invitado): la respuesta falla sin reintentos y se indica", async () => {
    const f = clienteFalso();
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    await m.empezar({ nivel: 1, tamano: 10, filtros: {} });
    f.erroresResponder.push(new ErrorApi(403, "limite_invitado", "Has usado tus 15 setups de prueba"));
    await m.responder("dudo");
    await hasta(() => m.obtener().limiteInvitado);
    expect(m.obtener().sesion?.respuestas.setup0?.estado).toBe("fallida");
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

  it("si no hay setups con esos filtros, lo dice y no crea sesión", async () => {
    const f = clienteFalso();
    f.cliente.crearSesion = async () => { throw new ErrorApi(422, "sin_setups", "Ningún setup cumple esos filtros"); };
    const m = new MotorSesion({ cliente: f.cliente, almacen: almacenMemoria(), esperar: esperarNunca });
    expect(await m.empezar({ nivel: 1, tamano: 20, filtros: {} })).toBe(false);
    expect(m.obtener().errorCreacion?.codigo).toBe("sin_setups");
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
