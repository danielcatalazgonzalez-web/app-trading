import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";
import { retoDePrueba } from "../test/reto";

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
  it("Inicio, Entrenar, Competir, Rankings y Perfil; marca la actual", async () => {
    renderizar("/entrenar");
    const barra = await screen.findByRole("navigation", { name: "Principal" });
    expect(within(barra).getAllByRole("link").map((l) => l.textContent)).toEqual(["Inicio", "Entrenar", "Competir", "Rankings", "Perfil"]);
    expect(within(barra).getByRole("link", { name: "Entrenar" })).toHaveAttribute("aria-current", "page");
    expect(within(barra).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
  });

  it("no sale en la bienvenida ni dentro de un ejercicio", async () => {
    renderizar("/bienvenida");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("navigation", { name: "Principal" })).not.toBeInTheDocument();
  });

  it("no sale al jugar el reto de fondeo: tiene su propia barra abajo (revisión final, crítico 1)", async () => {
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba() } });
    await screen.findByRole("main");
    expect(screen.queryByRole("navigation", { name: "Principal" })).not.toBeInTheDocument();
  });

  it("la cabecera ya no tiene la rueda de Ajustes", async () => {
    renderizar("/");
    await screen.findByRole("navigation", { name: "Principal" });
    expect(screen.queryByRole("link", { name: "Ajustes" })).not.toBeInTheDocument();
  });
});

describe("contador del invitado en la cabecera", () => {
  const invitado = { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 6, mayorEdad: false }) } };
  it("sale en la app («14 de 20», lleva a Perfil)", async () => {
    renderizar("/entrenar", invitado);
    expect(await screen.findByRole("link", { name: "Te quedan 14 de 20 setups de prueba" })).toHaveAttribute("href", "/perfil");
  });
  it("no sale en la bienvenida, antes de elegir", async () => {
    renderizar("/bienvenida", { ...invitado, bienvenida: true });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("link", { name: /Te quedan/ })).not.toBeInTheDocument();
  });
});
