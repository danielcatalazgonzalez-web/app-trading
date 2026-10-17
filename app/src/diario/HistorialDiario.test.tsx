import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { EstadoDiario, FilaHistorialDiario } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const estado = { fecha: "2026-10-17", numero: 6, setups: [], sesion: null, respondidos: 0, completado: false, racha: 3, rachaMaxima: 7 } as EstadoDiario;
const fila = (dia: number): FilaHistorialDiario => ({
  fecha: `2026-09-${String(dia).padStart(2, "0")}`, numero: dia, casillas: ["acierto", "fallo", "duda", "acierto", "acierto"], rTotal: 1.4,
});

describe("el historial de retos diarios", () => {
  it("la racha y la máxima arriba; cada reto con su fecha, sus casillas y su R, que lleva a su resultado", async () => {
    renderizar("/diarios", { cliente: { diario: async () => estado, diarios: async () => [fila(16), fila(15)] } });
    expect(await screen.findByRole("heading", { level: 1, name: "Retos diarios" })).toBeInTheDocument();
    expect(await screen.findByText("3 días · Máxima: 7")).toBeInTheDocument();
    const filas = within(screen.getByRole("list", { name: "Retos diarios" })).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(within(filas[0]).getByText("Reto #16 · 16 sept 2026")).toBeInTheDocument();
    expect(within(filas[0]).getByRole("img", { name: "Tus 5 setups: acierto, fallo, duda, acierto, acierto" })).toBeInTheDocument();
    expect(within(filas[0]).getByText("+1,40 R")).toBeInTheDocument();
    expect(within(filas[0]).getByRole("link")).toHaveAttribute("href", "/diario/2026-09-16");
  });

  it("«Ver más» trae los 20 siguientes, y avisa si falla", async () => {
    const primeros = Array.from({ length: 20 }, (_, i) => fila(30 - i));
    const diarios = vi.fn().mockResolvedValueOnce(primeros).mockRejectedValueOnce(new Error("sin red")).mockResolvedValueOnce([fila(9)]);
    renderizar("/diarios", { cliente: { diario: async () => estado, diarios } });
    await userEvent.click(await screen.findByRole("button", { name: "Ver más" }));
    expect(diarios).toHaveBeenLastCalledWith("2026-09-11");
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron cargar más retos.");
    await userEvent.click(screen.getByRole("button", { name: "Ver más" }));
    expect(await screen.findByText("Reto #9 · 9 sept 2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver más" })).not.toBeInTheDocument();   // ya no hay más
  });

  it("sin retos completados, su texto", async () => {
    renderizar("/diarios", { cliente: { diario: async () => ({ ...estado, racha: 0, rachaMaxima: 0 }), diarios: async () => [] } });
    expect(await screen.findByText("Aún no has completado ningún reto diario.")).toBeInTheDocument();
  });
});
