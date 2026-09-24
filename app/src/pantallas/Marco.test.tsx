import { screen } from "@testing-library/react";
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

  it("desde Ajustes vuelve a la pantalla de la que venías", async () => {
    const { router } = renderizar("/legal");
    await userEvent.click(await screen.findByRole("link", { name: "Ajustes" }));
    expect(await screen.findByRole("heading", { name: "Ajustes", level: 1 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(router.state.location.pathname).toBe("/legal");
  });

  it("desde Legal vuelve a Inicio", async () => {
    const { router } = renderizar("/legal");
    await userEvent.click(await screen.findByRole("button", { name: "Volver" }));
    expect(router.state.location.pathname).toBe("/");
  });
});
