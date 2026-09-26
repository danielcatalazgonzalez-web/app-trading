import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

describe("bienvenida", () => {
  it("la primera vez, / lleva a la bienvenida; «Entrar sin cuenta» la marca y vuelve a Inicio", async () => {
    const { router } = renderizar("/", { bienvenida: true });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
    expect(await screen.findByText("15 setups de prueba · nivel 1 · filtros básicos")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(localStorage.getItem("bienvenida-vista")).toBe("1");
  });

  it("«Entrar sin cuenta» al pasar el ratón solo ilumina el texto: sin recuadro de fondo", async () => {
    renderizar("/bienvenida", { bienvenida: true });
    const boton = await screen.findByRole("button", { name: "Entrar sin cuenta →" });
    expect(boton.className).toMatch(/hover:text-tinta/);
    expect(boton.className).not.toMatch(/hover:bg-/);
  });

  it("vista una vez, / ya no redirige", async () => {
    const { router } = renderizar("/");
    await screen.findByRole("heading", { level: 1 });
    expect(router.state.location.pathname).toBe("/");
  });

  it("«¿Ya tienes cuenta? Entrar» abre el panel en modo entrar", async () => {
    renderizar("/bienvenida", { bienvenida: true });
    await userEvent.click(await screen.findByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("dialog", { name: "Entra en tu cuenta" })).toBeInTheDocument();
  });
});
