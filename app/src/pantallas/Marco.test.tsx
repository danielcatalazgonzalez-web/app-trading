import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

// Ajustes dibuja una vista previa con Lightweight Charts, que necesita un canvas real (no lo hay en jsdom).
vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div /> }));

describe("flecha «Volver» de la cabecera", () => {
  it("no sale en Inicio", async () => {
    renderizar("/");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: "Volver" })).not.toBeInTheDocument();
  });

  it("desde Ajustes vuelve a la pantalla de la que venías (Perfil)", async () => {
    const { router } = renderizar("/perfil");
    await userEvent.click(await screen.findByRole("link", { name: /Ajustes/ }));
    expect(await screen.findByRole("heading", { name: "Ajustes", level: 1 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(router.state.location.pathname).toBe("/perfil");
  });

  it("Legal abierto directamente vuelve a Perfil", async () => {
    const { router } = renderizar("/legal");
    await userEvent.click(await screen.findByRole("button", { name: "Volver" }));
    expect(router.state.location.pathname).toBe("/perfil");
  });
});

describe("barra de navegación", () => {
  it("Inicio, Entrenar y Perfil; marca la actual", async () => {
    renderizar("/entrenar");
    const barra = await screen.findByRole("navigation", { name: "Principal" });
    expect(within(barra).getAllByRole("link").map((l) => l.textContent)).toEqual(["Inicio", "Entrenar", "Perfil"]);
    expect(within(barra).getByRole("link", { name: "Entrenar" })).toHaveAttribute("aria-current", "page");
    expect(within(barra).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
  });

  it("no sale en la bienvenida ni dentro de un ejercicio", async () => {
    renderizar("/bienvenida");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("navigation", { name: "Principal" })).not.toBeInTheDocument();
  });

  it("la cabecera ya no tiene la rueda de Ajustes", async () => {
    renderizar("/");
    await screen.findByRole("navigation", { name: "Principal" });
    expect(screen.queryByRole("link", { name: "Ajustes" })).not.toBeInTheDocument();
  });
});
