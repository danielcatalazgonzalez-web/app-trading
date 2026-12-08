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
const dec = (activo: string, entro: boolean, r: number, nivel: 1 | 2 = 1): DecisionRevelada => ({
  id: ++n, setup: `s${n}`, nivel, decision: entro ? "entraria" : "no_entraria", direccion: "compra", rCompra: r, rVenta: -r,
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

  // Prueba en el navegador del 2026-12-07, punto 12.
  const global = () => screen.findByRole("region", { name: "Con todo lo que has jugado" });
  const cincoEnNivel2 = () => [
    ...Array.from({ length: 5 }, () => dec("xauusd", true, 1, 2)),
    ...Array.from({ length: 2 }, () => dec("xauusd", true, 1, 1)),
  ];

  it("abre en el nivel con más decisiones", async () => {
    const decisiones = cincoEnNivel2();
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones, siguiente: null, version: 0 }) } });
    await within(await global()).findByText("5 decisiones");
    expect(screen.getByRole("radio", { name: /Nivel 2/ })).toBeChecked();
  });

  it("con empate abre en el nivel 1", async () => {
    const decisiones = [dec("xauusd", true, 1, 1), dec("xauusd", true, 1, 2)];
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones, siguiente: null, version: 0 }) } });
    await within(await global()).findByText("1 decisión");
    expect(screen.getByRole("radio", { name: /Nivel 1/ })).toBeChecked();
  });

  it("si el usuario elige el nivel 1 a mano, se queda en el 1", async () => {
    const decisiones = cincoEnNivel2();
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones, siguiente: null, version: 0 }) } });
    await within(await global()).findByText("5 decisiones");
    await userEvent.click(screen.getByRole("radio", { name: /Nivel 1/ }));
    await within(await global()).findByText("2 decisiones");
    expect(screen.getByRole("radio", { name: /Nivel 1/ })).toBeChecked();
  });

  it("con pocas decisiones: una línea y las categorías plegadas", async () => {
    const decisiones = Array.from({ length: 10 }, () => dec("xauusd", true, 1));
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones, siguiente: null, version: 0 }) } });
    expect(await screen.findByText("Aún ninguna categoría tiene veredicto: cada una necesita 20 decisiones, y la que más tiene lleva 10.")).toBeInTheDocument();
    expect(screen.queryByText(/^El veredicto por categoría/)).not.toBeInTheDocument();
    const resumen = screen.getByText("Ver las categorías");
    expect(resumen.closest("details")).not.toHaveAttribute("open");
    for (const f of screen.getAllByText("Faltan 10 decisiones")) expect(f).not.toBeVisible();
    await userEvent.click(resumen);
    const activos = await screen.findByRole("region", { name: "Activo" });
    expect(within(activos).getByText("Faltan 10 decisiones")).toBeVisible();
  });

  it("sin decisiones en el nivel: solo la línea corta, sin plegable", async () => {
    renderizar("/progreso", { cliente: { yo: registrado, decisiones: async () => ({ decisiones: [], siguiente: null, version: 0 }) } });
    expect(await screen.findByText("Aún ninguna categoría tiene veredicto: cada una necesita 20 decisiones.")).toBeInTheDocument();
    expect(screen.queryByText("Ver las categorías")).not.toBeInTheDocument();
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
