import { construirResumen } from "@app/nucleo";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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

  it("invitado: el candado con «Crea tu cuenta gratis», como en «Retos de fondeo», sin pedir el historial", async () => {
    const examenes = vi.fn(async () => []);
    renderizar("/examenes", {
      cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 3, mayorEdad: true }), examenes },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    expect(await screen.findByRole("heading", { name: "Historial de exámenes" })).toBeInTheDocument();
    expect(screen.getByText("Regístrate gratis para desbloquear")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo cargar el historial.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crea tu cuenta gratis" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Regístrate gratis para hacer exámenes");
    expect(examenes).not.toHaveBeenCalled();
  });

  it("vacío: «Aún no has hecho ningún examen» con «Hacer un examen», que abre Entrenar en Examen sin guardar el modo (arreglo 6)", async () => {
    vi.stubGlobal("fetch", async () => Response.json(construirResumen([], [])));   // el catálogo, que Entrenar pide al abrirse
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const { router } = renderizar("/examenes", { cliente: { examenes: async () => [] } });
    await userEvent.click(await screen.findByRole("button", { name: "Hacer un examen" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
    expect(screen.queryByText("Aún no has hecho ningún examen")).not.toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: /^Examen/ })).toBeChecked();
    expect(JSON.parse(localStorage.getItem("preferencias")!)).not.toHaveProperty("modoSesion");
  });
});
