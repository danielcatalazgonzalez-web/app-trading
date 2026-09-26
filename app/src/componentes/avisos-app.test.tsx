import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

const ponerEnLinea = (enLinea: boolean) => {
  Object.defineProperty(navigator, "onLine", { value: enLinea, configurable: true });
  window.dispatchEvent(new Event(enLinea ? "online" : "offline"));
};

describe("avisos de la app", () => {
  afterEach(() => {
    ponerEnLinea(true);
    vi.unstubAllGlobals();
  });

  it("sin conexión se ve el aviso, y desaparece al volver", async () => {
    renderizar("/");
    await screen.findByRole("heading", { level: 1 });
    act(() => ponerEnLinea(false));
    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
    act(() => ponerEnLinea(true));
    expect(screen.queryByText("Sin conexión")).not.toBeInTheDocument();
  });

  it("inicio ofrece continuar la sesión a medias", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ v: 1, activos: [], estrategias: [], total: 10, combinaciones: [[0, 0, 0, 0, 0, 0, 0, 10]] }));
    const { router } = renderizar("/entrenar", {
      cliente: { crearSesion: async () => ({ id: "s1", setups: ["aaaaaaaaaaa2", "aaaaaaaaaaa3"] }) },
    });
    await userEvent.click(await screen.findByRole("button", { name: /Empezar/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));   // la sesión ya está creada
    await act(() => router.navigate("/"));
    await userEvent.click(await screen.findByRole("button", { name: "Continuar la sesión 1" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));
  });
});
