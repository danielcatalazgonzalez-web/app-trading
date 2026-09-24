import { type EntradaCatalogo, type SetupAntes, construirResumen } from "@app/nucleo";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResultadoSetup } from "../api/tipos";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/PanelGraficos", () => ({ PanelGraficos: () => <div data-testid="graficos" /> }));

const IDS = ["aaaaaaaaaaa2", "aaaaaaaaaaa3"];
const velas = Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]);
const antesFalso = (id: string) => ({
  v: 1, id, activo: "xauusd", nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
  unidad: "$", decimales: 2, stop: 4.2, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: velas },
}) as unknown as SetupAntes;
const resultadoFalso = (id: string) => ({
  v: 1, id, direccion: "compra", velas: {},
  compra: { r: 1.17, toca: "objetivo", minutos: 47 }, venta: { r: -1.03, toca: "stop", minutos: 20 },
}) as unknown as ResultadoSetup;
const entrada = { id: "x", estrategia: "rebote_rsi", direccion: "compra", etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", puntos_dificultad: 0, indicadores: [] } } as unknown as EntradaCatalogo;
const resumen = construirResumen([{ activo: "xauusd", estilo: "intradia", setups: [entrada, entrada] }], [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }]);

beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

describe("sesión de entrenamiento", () => {
  it("de principio a fin en el nivel 1: decidir, ver el resultado, pasar y ver el resumen", async () => {
    const responder = vi.fn(async (_s: string, setup: string, _decision: string) => resultadoFalso(setup));
    const { router } = renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),
        responder,
      },
    });
    await userEvent.click(await screen.findByRole("button", { name: /Empezar/ }));

    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText(/mié \d{2}:45/)).toBeInTheDocument();
    expect(screen.queryByText(/Tocó/)).not.toBeInTheDocument();       // nada del resultado antes de responder
    await userEvent.keyboard("s");                                      // «Entraría»
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(screen.getByText("+1,17 R")).toBeInTheDocument();
    expect(screen.getByText(/El RSI 14 volvió a subir/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Tu decisión" })).not.toBeInTheDocument();   // definitiva

    await userEvent.click(screen.getByRole("button", { name: "Siguiente →" }));
    expect(await screen.findByText("2 / 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^No entraría/ }));
    expect(await screen.findByText("Te has perdido +1,17 R")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver resumen →" }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/sesion/resumen"));
    expect(await screen.findByRole("heading", { name: "Sesión terminada" })).toBeInTheDocument();
    expect(screen.getByText("De los setups que descartaste, 1 habrían ganado y 0 habrían perdido.")).toBeInTheDocument();
    expect(responder.mock.calls.map((c) => c[2])).toEqual(["entraria", "no_entraria"]);
  });

  it("sin sesión, el ejercicio lleva a Entrenar", async () => {
    const { router } = renderizar("/sesion");
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
  });
});
