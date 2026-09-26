import { type DecisionRevelada, mapaDelOjo } from "@app/nucleo";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calcularMapa } from "./mapa";

const cat = { activo: "xauusd", estrategia: "rebote_rsi", tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil" };
const ds: DecisionRevelada[] = Array.from({ length: 40 }, (_, i) => ({
  setup: `s${i}`, nivel: 1, decision: i % 2 ? "entraria" : "no_entraria", direccion: "compra", rCompra: i % 3 ? 1.2 : -1, rVenta: -1, categorias: cat,
}));

/** Un Worker de mentira: guarda lo que recibe y responde cuando la prueba quiere. */
class WorkerFalso {
  static creados: WorkerFalso[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  recibido: unknown = null;
  terminado = false;
  constructor(public url: URL | string, public opciones?: WorkerOptions) {
    WorkerFalso.creados.push(this);
  }
  postMessage(datos: unknown) {
    this.recibido = datos;
  }
  terminate() {
    this.terminado = true;
  }
  responder(datos: unknown) {
    this.onmessage?.({ data: datos } as MessageEvent);
  }
  fallar() {
    this.onerror?.({ message: "roto" } as ErrorEvent);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  WorkerFalso.creados = [];
});

describe("calcularMapa: el mapa de tu ojo fuera del hilo principal", () => {
  it("sin Worker (navegador antiguo, pruebas), lo calcula aquí mismo", async () => {
    vi.stubGlobal("Worker", undefined);
    expect(await calcularMapa(ds, 1)).toEqual(mapaDelOjo(ds, 1));
  });

  it("con Worker, se lo pide a un worker de módulo y lo cierra al terminar", async () => {
    vi.stubGlobal("Worker", WorkerFalso);
    const promesa = calcularMapa(ds, 2);
    const w = WorkerFalso.creados[0];
    expect(w.opciones).toEqual({ type: "module" });
    expect(w.recibido).toEqual({ ds, nivel: 2 });
    const respuesta = { global: { estado: "datos_insuficientes" }, celdas: [] };
    w.responder(respuesta);
    expect(await promesa).toEqual(respuesta);
    expect(w.terminado).toBe(true);
  });

  it("si el worker falla, lo calcula aquí mismo", async () => {
    vi.stubGlobal("Worker", WorkerFalso);
    const promesa = calcularMapa(ds, 1);
    WorkerFalso.creados[0].fallar();
    expect(await promesa).toEqual(mapaDelOjo(ds, 1));
    expect(WorkerFalso.creados[0].terminado).toBe(true);
  });

  it("al cancelar (cambiar de nivel o salir de la pantalla) cierra el worker", async () => {
    vi.stubGlobal("Worker", WorkerFalso);
    const control = new AbortController();
    const promesa = calcularMapa(ds, 1, { signal: control.signal });
    control.abort();
    await expect(promesa).rejects.toMatchObject({ name: "AbortError" });
    expect(WorkerFalso.creados[0].terminado).toBe(true);
  });
});
