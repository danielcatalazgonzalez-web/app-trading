import { type DecisionRevelada, construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

const resumen = construirResumen([], [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }, { id: "eurusd", nombre: "EUR/USD", familia: "divisas", unidad: "pips" }]);
beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

let n = 0;
// Cada prueba, su usuario: la copia local del progreso es por usuario y fake-indexeddb dura todo el fichero.
const registrado = async () => ({ id: crypto.randomUUID(), anonimo: false, respondidos: 0, mayorEdad: true });
const dec = (activo: string, entro: boolean, r: number): DecisionRevelada => ({
  id: ++n, setup: `s${n}`, nivel: 1, decision: entro ? "entraria" : "no_entraria", direccion: "compra", rCompra: r, rVenta: -r,
  categorias: { activo, estrategia: "rebote_rsi", tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil" },
});

describe("progreso", () => {
  it("mapa con celdas y «Faltan N decisiones»", async () => {
    const decisiones = [
      ...Array.from({ length: 25 }, (_, i) => dec("xauusd", i % 2 === 0, i % 3 ? 1.2 : -1)),
      ...Array.from({ length: 5 }, () => dec("eurusd", true, -1)),
    ];
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones, siguiente: null, version: 0 }) } });
    const activos = await screen.findByRole("region", { name: "Activo" });
    expect(await within(activos).findByText("EUR/USD")).toBeInTheDocument();   // los nombres llegan con el catálogo, tras pintar
    expect(within(activos).getByText("Faltan 15 decisiones")).toBeInTheDocument();
    expect(within(activos).getByText("Oro")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Con todo lo que has jugado" })).getByText("30 decisiones")).toBeInTheDocument();
  });

  it("nivel 2: su propio mapa", async () => {
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones: [dec("xauusd", true, 1)], siguiente: null, version: 0 }) } });
    await within(await screen.findByRole("region", { name: "Con todo lo que has jugado" })).findByText("1 decisión");
    await userEvent.click(screen.getByRole("radio", { name: /Nivel 2/ }));
    expect(await screen.findByText("0 decisiones")).toBeInTheDocument();
  });

  it("el mapa se calcula en un worker, no en el hilo principal", async () => {
    const pedidos: unknown[] = [];
    class WorkerFalso {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror = null;
      postMessage(datos: unknown) {
        pedidos.push(datos);
        const global = { estado: "datos_insuficientes", ventaja: null, p: null, n: 777, operaciones: 0 };
        setTimeout(() => this.onmessage?.({ data: { global, celdas: [] } } as MessageEvent), 0);
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", WorkerFalso);
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones: [dec("xauusd", true, 1)], siguiente: null, version: 0 }) } });
    await within(await screen.findByRole("region", { name: "Con todo lo que has jugado" })).findByText("777 decisiones");
    expect(pedidos).toEqual([{ ds: [expect.objectContaining({ setup: expect.any(String) })], nivel: 1 }]);
  });

  it("invitado: el candado con «Crea tu cuenta gratis», como en el historial y los retos, sin pedir nada", async () => {
    const decisiones = vi.fn();
    renderizar("/progreso", { cliente: { decisiones, yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) } });
    expect(await screen.findByText("Regístrate gratis para desbloquear")).toBeInTheDocument();
    expect(screen.getByText("El veredicto frente al azar con todo lo que juegues y el mapa de tu ojo.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crea tu cuenta gratis" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Regístrate gratis para ver tu progreso");
    expect(decisiones).not.toHaveBeenCalled();
  });
});
