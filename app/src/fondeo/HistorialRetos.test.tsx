import { construirResumen } from "@app/nucleo";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FilaHistorialReto } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const resumen = construirResumen([], [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }]);
beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

const fila = (i: number, o: Partial<FilaHistorialReto> = {}): FilaHistorialReto => ({
  id: `r${i}`, creada: new Date(Date.UTC(2026, 8, 20, 10, i)).toISOString(), capital: 2_500_000, estilo: "swing", activos: ["xauusd"],
  estado: "terminada", motivo: "limite_total", pct: -10.2, ...o,
});

describe("historial de retos", () => {
  it("filas con fecha, capital, activos, estado y %; la abierta lleva a jugar; «Ver más»", async () => {
    const primera = Array.from({ length: 20 }, (_, i) => fila(40 - i, i === 0 ? { estado: "en_curso", motivo: null, pct: null } : {}));
    const retos = vi.fn().mockResolvedValueOnce(primera).mockResolvedValueOnce([fila(1, { motivo: "superado", pct: 10.41 })]);
    renderizar("/fondeos", { cliente: { retos } });
    expect(await screen.findByRole("heading", { level: 1, name: "Retos de fondeo" })).toBeInTheDocument();
    const enlaces = await screen.findAllByRole("link", { name: /25\.000\s\$/ });
    expect(enlaces[0]).toHaveAttribute("href", "/fondeo/jugar");
    expect(enlaces[0]).toHaveTextContent("En curso");
    expect(enlaces[1]).toHaveAttribute("href", "/fondeo/r39");
    expect(enlaces[1]).toHaveTextContent("No superado");
    expect(enlaces[1]).toHaveTextContent("−10,20 %");
    await vi.waitFor(() => expect(enlaces[1]).toHaveTextContent("Oro"));   // el nombre llega con el catálogo, tras pintar
    await userEvent.click(screen.getByRole("button", { name: "Ver más" }));
    await vi.waitFor(() => expect(screen.getAllByRole("link", { name: /25\.000\s\$/ })).toHaveLength(21));
    expect(retos).toHaveBeenLastCalledWith(primera[19].creada);
    expect(screen.getAllByRole("link", { name: /25\.000\s\$/ })[20]).toHaveTextContent("Superado");
  });

  it("las del competitivo: su distintivo y temporada, sin activos ni estilo; la abierta lleva a jugarla; sin setups, lo dice", async () => {
    const torneo = (i: number, o: Partial<FilaHistorialReto>) => fila(i, { modo: "torneo", capital: 10_000_000, estilo: "mixto", activos: [],
      temporada: "2026-T5", estadoTorneo: "terminada", ...o });
    renderizar("/fondeos", { cliente: { retos: async () => [torneo(3, { estado: "en_curso", motivo: null, pct: null, estadoTorneo: "en_curso" }),
      torneo(2, { motivo: "fin_mes", pct: 3.03 })] } });
    const enlaces = await screen.findAllByRole("link", { name: /Competitivo · 100\.000\s\$/ });
    expect(enlaces[0]).toHaveAttribute("href", "/fondeo/competitivo");
    expect(enlaces[1]).toHaveTextContent("Se acabaron los setups de tu cuenta.");
    expect(enlaces[1]).not.toHaveTextContent(/objetivo|Oro|Swing/);
  });

  it("vacío: «Aún no has hecho ningún reto» con «Empezar un reto»", async () => {
    const { router } = renderizar("/fondeos");
    expect(await screen.findByText("Aún no has hecho ningún reto")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Empezar un reto" }));
    expect(router.state.location.pathname).toBe("/fondeo");
  });
  it("si «Ver más» falla, lo dice y deja reintentar", async () => {
    const primera = Array.from({ length: 20 }, (_, i) => fila(40 - i));
    const retos = vi.fn().mockResolvedValueOnce(primera).mockRejectedValueOnce(new TypeError("sin red"))
      .mockResolvedValueOnce([fila(1, { motivo: "superado", pct: 10.41 })]);
    renderizar("/fondeos", { cliente: { retos } });
    await userEvent.click(await screen.findByRole("button", { name: "Ver más" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron cargar más retos.");
    await userEvent.click(screen.getByRole("button", { name: "Ver más" }));
    await vi.waitFor(() => expect(screen.getAllByRole("link", { name: /25\.000\s\$/ })).toHaveLength(21));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
