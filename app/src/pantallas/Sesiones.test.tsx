import { type EntradaCatalogo, type SetupAntes, construirResumen } from "@app/nucleo";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/PanelGraficos", () => ({ PanelGraficos: () => <div data-testid="graficos" /> }));

const velas = Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]);
const antesFalso = (id: string) => ({
  v: 1, id, activo: "xauusd", nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
  unidad: "$", decimales: 2, stop: 4.2, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: velas },
}) as unknown as SetupAntes;
const entrada = { id: "x", estrategia: "rebote_rsi", direccion: "compra", etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", puntos_dificultad: 0, indicadores: [] } } as unknown as EntradaCatalogo;
const resumen = construirResumen(
  [{ activo: "xauusd", estilo: "intradia", setups: [entrada, entrada] }, { activo: "eurusd", estilo: "intradia", setups: [entrada, entrada] }],
  [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }, { id: "eurusd", nombre: "EUR/USD", familia: "divisas", unidad: "pips" }],
);

beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

/** Cada sesión creada, con su id y sus setups propios. */
function clienteSesiones() {
  let n = 0;
  return {
    crearSesion: async () => {
      n++;
      return { id: `s${n}`, setups: [`aaaaaaaaaa${n}1`, `aaaaaaaaaa${n}2`] };
    },
    antes: async (_s: string, setup: string) => antesFalso(setup),
  };
}

async function empezarDesdeEntrenar(router: { navigate: (a: string) => Promise<void>; state: { location: { pathname: string } } }) {
  if (router.state.location.pathname !== "/entrenar") await act(() => router.navigate("/entrenar"));
  await userEvent.click(await screen.findByRole("button", { name: /Empezar/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));
  expect(await screen.findByText("COMPRA")).toBeInTheDocument();
}

describe("varias sesiones a medias", () => {
  it("Inicio las lista con su número, activos, nivel y progreso; «Continuar» retoma la elegida", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ filtros: { activos: ["xauusd"] } }));
    const { router } = renderizar("/entrenar", { cliente: clienteSesiones() });
    await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/"));
    await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/"));

    const lista = await screen.findByRole("list", { name: "Sesiones a medias" });
    const filas = within(lista).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent("Sesión 1");
    expect(filas[0]).toHaveTextContent("Oro · Nivel 1 · 1 / 2");
    expect(filas[1]).toHaveTextContent("Sesión 2");
    expect(filas[1]).toHaveTextContent("Oro · Nivel 1 · 1 / 2");

    await userEvent.click(within(filas[0]).getByRole("button", { name: "Continuar la sesión 1" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));
    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
  });

  it("«Abandonar sesión» desde dentro, con confirmación: vuelve a Inicio y ya no aparece", async () => {
    const { router } = renderizar("/entrenar", { cliente: clienteSesiones() });
    await empezarDesdeEntrenar(router);
    await userEvent.click(screen.getByRole("button", { name: "Abandonar sesión" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent("Lo que ya has respondido cuenta en tu progreso");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Abandonar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("list", { name: "Sesiones a medias" })).not.toBeInTheDocument();
  });

  it("«Borrar» desde Inicio, con confirmación: «Cancelar» la deja; «Borrar» la quita y la lista se va con la última", async () => {
    const { router } = renderizar("/entrenar", { cliente: clienteSesiones() });
    await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/"));
    await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/"));
    const lista = await screen.findByRole("list", { name: "Sesiones a medias" });

    await userEvent.click(within(lista).getByRole("button", { name: "Borrar la sesión 1" }));
    let dialogo = await screen.findByRole("dialog", { name: "¿Borrar la sesión 1?" });
    expect(dialogo).toHaveTextContent("Lo que ya has respondido sigue contando en tu progreso; los setups que faltan se descartan.");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);

    await userEvent.click(within(lista).getByRole("button", { name: "Borrar la sesión 1" }));
    dialogo = await screen.findByRole("dialog", { name: "¿Borrar la sesión 1?" });
    await userEvent.click(within(dialogo).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(within(lista).getAllByRole("listitem")).toHaveLength(1));
    expect(lista).toHaveTextContent("Sesión 2");
    expect(router.state.location.pathname).toBe("/");

    await userEvent.click(within(lista).getByRole("button", { name: "Borrar la sesión 2" }));   // la activa
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(screen.queryByRole("list", { name: "Sesiones a medias" })).not.toBeInTheDocument());
  });

  it("el invitado también puede borrar una sesión a medias", async () => {
    const { router } = renderizar("/entrenar", {
      cliente: { ...clienteSesiones(), yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) },
    });
    await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/"));
    const lista = await screen.findByRole("list", { name: "Sesiones a medias" });
    await userEvent.click(within(lista).getByRole("button", { name: "Borrar la sesión 1" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(screen.queryByRole("list", { name: "Sesiones a medias" })).not.toBeInTheDocument());
  });

  it("Entrenar avisa de que la nueva no borra las otras; con 5 a medias no deja empezar otra", async () => {
    const { router } = renderizar("/entrenar", { cliente: clienteSesiones() });
    await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/entrenar"));
    expect(await screen.findByText("Tienes 1 sesión a medias. La nueva no la borra: las sigues desde Inicio.")).toBeInTheDocument();
    for (let i = 0; i < 4; i++) await empezarDesdeEntrenar(router);
    await act(() => router.navigate("/entrenar"));
    expect(await screen.findByText("Tienes 5 sesiones a medias: borra alguna desde Inicio para empezar otra.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Empezar/ })).toBeDisabled();
  }, 30_000);
});
