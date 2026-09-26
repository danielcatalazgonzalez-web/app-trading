import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { FilaExamen } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const fila = (i: number, o: Partial<FilaExamen> = {}): FilaExamen => ({
  id: `e${i}`, creada: new Date(Date.UTC(2026, 8, 20, 10, i)).toISOString(), nivel: 1, tamano: 30, estado: "terminada",
  completa: true, respondidas: 30, veredicto: { estado: "rojo", ventaja: -0.1, p: 0.6 }, ...o,
});

describe("historial de exámenes", () => {
  it("lista, «Incompleto», enlace a la revisión y «Ver más»", async () => {
    const primera = Array.from({ length: 20 }, (_, i) => fila(40 - i, i === 0 ? { completa: false, respondidas: 5 } : {}));
    const examenes = vi.fn().mockResolvedValueOnce(primera).mockResolvedValueOnce([fila(1)]);
    renderizar("/examenes", { cliente: { examenes } });
    expect(await screen.findByText("Incompleto")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /30 setups/ })[0]).toHaveAttribute("href", "/examenes/e40");
    await userEvent.click(screen.getByRole("button", { name: "Ver más" }));
    await vi.waitFor(() => expect(screen.getAllByRole("link", { name: /30 setups/ })).toHaveLength(21));
    expect(examenes).toHaveBeenLastCalledWith(primera[19].creada);
    expect(screen.queryByRole("button", { name: "Ver más" })).not.toBeInTheDocument();
  });

  it("vacío: «Aún no has hecho ningún examen» con «Hacer un examen»", async () => {
    const { router } = renderizar("/examenes", { cliente: { examenes: async () => [] } });
    await userEvent.click(await screen.findByRole("button", { name: "Hacer un examen" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
    expect(screen.queryByText("Aún no has hecho ningún examen")).not.toBeInTheDocument();
  });
});
