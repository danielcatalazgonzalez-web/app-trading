import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

describe("inicio", () => {
  it("enseña lo que llega pronto como tarjetas sin activar", async () => {
    renderizar("/");
    const seccion = (await screen.findByRole("heading", { name: "Próximamente" })).closest("section")!;
    const tarjetas = within(seccion).getAllByRole("listitem");
    expect(tarjetas.map((t) => within(t).getByRole("heading").textContent))
      .toEqual(["Reto diario", "Cuenta de fondeo", "Rankings", "Competiciones"]);
    for (const t of tarjetas) expect(t).toHaveTextContent("Llega pronto");
    expect(within(seccion).queryAllByRole("link")).toHaveLength(0);     // nada que pulsar todavía
    expect(within(seccion).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("inicio: continuar un examen", () => {
  it("con un examen abierto en el servidor, Inicio ofrece «Continuar examen (4 / 30)»", async () => {
    renderizar("/", { cliente: { examenActual: async () => ({ id: "e1", nivel: 1, tamano: 30, filtros: {},
      setups: Array.from({ length: 30 }, (_, i) => `s${i}`), respondidos: ["s0", "s1", "s2"] }) } });
    expect(await screen.findByRole("button", { name: "Continuar examen (4 / 30)" })).toBeInTheDocument();
  });
});

describe("inicio: tarjeta de examen", () => {
  it("abre Entrenar en modo examen; para el invitado lleva candado", async () => {
    const { router } = renderizar("/");
    await userEvent.click(await screen.findByRole("button", { name: /Haz un examen/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
    expect(JSON.parse(localStorage.getItem("preferencias")!).modoSesion).toBe("examen");
  });

  it("invitado: con candado y sin navegar", async () => {
    const { router } = renderizar("/", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    const tarjeta = await screen.findByRole("button", { name: /Haz un examen/ });
    expect(tarjeta).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(tarjeta);
    expect(router.state.location.pathname).toBe("/");
  });
});
