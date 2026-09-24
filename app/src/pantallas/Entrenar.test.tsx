import { type EntradaCatalogo, construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import { renderizar } from "../test/renderizar";

const entrada = (estrategia: string, dificultad: string, tendencia: string) =>
  ({ id: "x", estrategia, direccion: "compra", etiquetas: { tendencia, volatilidad: "normal", sesion: "londres", dificultad, puntos_dificultad: 0, indicadores: [] } }) as unknown as EntradaCatalogo;
const resumen = construirResumen([
  { activo: "xauusd", estilo: "intradia", setups: Array.from({ length: 30 }, () => entrada("rebote_rsi", "facil", "alcista")) },
  { activo: "btcusd", estilo: "swing", setups: Array.from({ length: 10 }, () => entrada("cruce_macd", "media", "rango")) },
], [
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" },
  { id: "btcusd", nombre: "Bitcoin", familia: "cripto", unidad: "$" },
]);

beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

describe("pantalla Entrenar", () => {
  it("muestra el contador con todo el catálogo", async () => {
    renderizar("/entrenar");
    expect(await screen.findByText("Unos 40 setups cumplen estos filtros")).toBeInTheDocument();
  });

  it("elegir un estilo cambia el contador y se recuerda", async () => {
    renderizar("/entrenar");
    await userEvent.click(await screen.findByRole("button", { name: /Estilo/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Swing" }));
    expect(await screen.findByText("Unos 10 setups cumplen estos filtros")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("preferencias")!).filtros.estilos).toEqual(["swing"]);
  });

  it("con filtros imposibles lo dice y no deja empezar", async () => {
    renderizar("/entrenar");
    await userEvent.click(await screen.findByRole("button", { name: /Más filtros/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Fácil" }));
    await userEvent.click(screen.getByRole("button", { name: "Rango" }));
    expect(await screen.findByText(/Ningún setup cumple todos estos filtros/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Empezar/ })).not.toBeInTheDocument();
  });

  it("el buscador y «toda la familia» eligen activos", async () => {
    renderizar("/entrenar");
    await userEvent.click(await screen.findByRole("button", { name: "Añadir activo" }));
    await userEvent.type(await screen.findByRole("searchbox", { name: "Buscar activo" }), "btc");
    expect(screen.queryByRole("button", { name: "Oro" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Toda la familia/ }));
    expect(await screen.findByRole("button", { name: "Quitar Bitcoin" })).toBeInTheDocument();
  });

  it("empezar crea la sesión con los filtros y lleva al ejercicio", async () => {
    const crearSesion = vi.fn(async () => ({ id: "s1", setups: ["aaaaaaaaaaaa"] }));
    const { router } = renderizar("/entrenar", { cliente: { crearSesion } });
    await userEvent.click(await screen.findByRole("button", { name: /Empezar · 20 setups/ }));
    expect(crearSesion).toHaveBeenCalledWith({ tipo: "entrenamiento", nivel: 1, tamano: 20, filtros: {} });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));
  });

  it("si la API no encuentra setups, lo explica", async () => {
    const crearSesion = vi.fn(async () => { throw new ErrorApi(422, "sin_setups", "Ningún setup cumple esos filtros"); });
    renderizar("/entrenar", { cliente: { crearSesion } });
    await userEvent.click(await screen.findByRole("button", { name: /Empezar/ }));
    const aviso = await screen.findByRole("heading", { name: "Filtros muy estrechos" });
    expect(within(aviso.parentElement!).getByText(/Quita alguno/)).toBeInTheDocument();
  });
});
